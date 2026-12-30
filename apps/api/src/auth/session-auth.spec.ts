import { createHash } from 'node:crypto';
import { AuthenticationModule } from '@nestjs/authentication';
import type { ExecutionContext } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { afterEach, describe, expect, it } from 'vitest';
import { PrismaService } from '../prisma/prisma.service.js';
import { recordingDb } from '../testing/recording-db.js';
import { PrismaSessionStore } from './prisma-session.store.js';
import { SessionAuth } from './session-auth.provider.js';

// The path of every signed-in request: the real library, session store and provider over a database
// client that records the statements instead of running them.

const NOW = Date.parse('2026-10-19T09:00:00Z');
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** As `randomToken()` makes them: 43 base64url characters. The session is stored by its SHA-256. */
const TOKEN = 'a'.repeat(43);
const SESSION_ID = createHash('sha256').update(TOKEN).digest('base64url');

const userColumns = {
  id: 'user-1',
  email: 'ada@example.com',
  email_verified: true,
  name: 'Ada',
};
const user = {
  id: 'user-1',
  email: 'ada@example.com',
  emailVerified: true,
  name: 'Ada',
};

interface Seed {
  expiresAt?: number;
  lastActiveAt?: number;
  mfa?: 'pending' | 'verified' | null;
  /** False when the user's row is gone. */
  userExists?: boolean;
}

/** A `timestamptz` as the driver hands it over. */
const timestamp = (ms: number) =>
  new Date(ms).toISOString().replace('T', ' ').replace('Z', '+00');

function sessionRow({
  expiresAt = NOW + DAY,
  lastActiveAt = NOW,
  mfa = null,
  userExists = true,
}: Seed) {
  return {
    id: SESSION_ID,
    user_id: 'user-1',
    created_at: timestamp(NOW - MINUTE),
    expires_at: timestamp(expiresAt),
    last_active_at: timestamp(lastActiveAt),
    mfa,
    metadata: null,
    // The joined user, as the database builds it.
    user: userExists ? JSON.stringify([userColumns]) : null,
  };
}

let moduleRef: TestingModule;

afterEach(async () => {
  await moduleRef.close();
});

/** Signs a request in by its headers; `seed` is the stored session, null for none. */
async function authenticate(
  seed: Seed | null,
  {
    method = 'GET',
    headers = { cookie: `__Host-sid=${TOKEN}` },
  }: { method?: string; headers?: Record<string, string> } = {},
) {
  const db = recordingDb((sql) =>
    seed && /^SELECT .* FROM "public"\."sessions"/s.test(sql)
      ? [sessionRow(seed)]
      : [],
  );
  moduleRef = await Test.createTestingModule({
    imports: [AuthenticationModule.forRoot({ session: { now: () => NOW } })],
    providers: [
      SessionAuth,
      PrismaSessionStore,
      { provide: PrismaService, useValue: db.prisma },
    ],
  }).compile();
  await moduleRef.init();

  const request = { method, headers };
  const context = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  const result = await moduleRef.get(SessionAuth).authenticate(context);
  return { result, db };
}

/**
 * The first word of each query sent: `SELECT`, `UPDATE` or `DELETE`. The client's `set_config`
 * calls are left out: they read no rows.
 */
const verbs = (statements: string[]) =>
  statements
    .filter((sql) => !sql.startsWith('SELECT set_config'))
    .map((sql) => sql.split(' ')[0]);

describe('signing a request in by its session cookie', () => {
  it('reads the session and its user in one query, the password hash left unread', async () => {
    const { result, db } = await authenticate({});

    expect(result?.user).toEqual(user);
    expect(verbs(db.statements)).toEqual(['SELECT']);
    expect(db.columnsRead('users')).toEqual([
      'email',
      'email_verified',
      'id',
      'name',
    ]);
  });

  it('keeps the joined user off the session', async () => {
    const { result } = await authenticate({});

    expect(result?.session).toEqual({
      id: SESSION_ID,
      userId: 'user-1',
      createdAt: new Date(NOW - MINUTE),
      expiresAt: new Date(NOW + DAY),
      lastActiveAt: new Date(NOW),
    });
  });

  it.each(['pending', 'verified'] as const)('reports MFA %s', async (mfa) => {
    const { result } = await authenticate({ mfa });

    expect(result?.mfa).toBe(mfa);
    expect(result?.session?.mfa).toBe(mfa);
  });

  it('signs nobody in for an unknown session', async () => {
    const { result, db } = await authenticate(null);

    expect(result).toBeNull();
    expect(verbs(db.statements)).toEqual(['SELECT']);
  });

  it('refuses a session past its absolute expiry and deletes it', async () => {
    const { result, db } = await authenticate({ expiresAt: NOW });

    expect(result).toBeNull();
    expect(verbs(db.statements)).toEqual(['SELECT', 'DELETE']);
  });

  it('refuses a session idle for a day, and leaves it in place', async () => {
    const { result, db } = await authenticate({ lastActiveAt: NOW - DAY });

    expect(result).toBeNull();
    expect(verbs(db.statements)).toEqual(['SELECT']);
  });

  it('records activity a minute after the last time', async () => {
    const { result, db } = await authenticate({
      lastActiveAt: NOW - MINUTE,
    });

    expect(result?.session?.lastActiveAt).toEqual(new Date(NOW));
    expect(verbs(db.statements)).toEqual(['SELECT', 'UPDATE']);
    expect(db.valuesSet('sessions', 'last_active_at')).toEqual([
      new Date(NOW).toISOString(),
    ]);
  });

  it('ends a session whose user is gone', async () => {
    const { result, db } = await authenticate({ userExists: false });

    expect(result).toBeNull();
    expect(verbs(db.statements).at(-1)).toBe('DELETE');
  });

  it('ignores the cookie on a write from another origin', async () => {
    const { result, db } = await authenticate(
      {},
      {
        method: 'POST',
        headers: {
          cookie: `__Host-sid=${TOKEN}`,
          host: 'api.farraza.test',
          origin: 'https://elsewhere.test',
        },
      },
    );

    expect(result).toBeNull();
    expect(db.statements).toEqual([]);
  });

  it.each<[string, Record<string, string>]>([
    ['no cookie header', {}],
    ['an empty cookie header', { cookie: '' }],
    ['an empty session cookie', { cookie: '__Host-sid=' }],
  ])('reads nothing for a request with %s', async (_case, headers) => {
    const { result, db } = await authenticate({}, { headers });

    expect(result).toBeNull();
    expect(db.statements).toEqual([]);
  });
});
