import { randomUUID } from 'node:crypto';
import { expect, test } from '@playwright/test';
import { API_URL } from '../setup/settings.ts';
import { ApiClient, type Answer } from '../support/api.ts';
import { createCompany, createJob, createUser, submission } from '../support/data.ts';
import { apiVisitorHeaders, newVisitorAddress } from '../support/visitor.ts';

const TEN_MINUTES = 600;

/** Makes one kind of call again and again. `visitor` is who it comes from. */
type Caller = (visitor: ApiClient) => Promise<Answer>;

interface Limit {
  route: string;
  limit: number;
  /** What each call answers until the limit is reached. */
  allowed: number;
  prepare: () => Promise<{ call: Caller; visitor?: ApiClient; other?: ApiClient }>;
}

const nobody = () => `nobody-${randomUUID()}@example.test`;

const LIMITS: Limit[] = [
  {
    route: 'sign-up',
    limit: 5,
    allowed: 409,
    prepare: async () => {
      const { name, email, password } = await createUser();
      return { call: (visitor) => visitor.call('POST', '/auth/sign-up', { name, email, password }) };
    },
  },
  {
    route: 'sign-in',
    limit: 10,
    allowed: 401,
    prepare: async () => ({ call: (visitor) => visitor.call('POST', '/auth/sign-in', { email: nobody(), password: 'not-the-password' }) }),
  },
  {
    route: 'forgot password',
    limit: 5,
    allowed: 202,
    prepare: async () => ({ call: (visitor) => visitor.call('POST', '/auth/password/forgot', { email: nobody() }) }),
  },
  {
    route: 'a new verification link',
    limit: 5,
    allowed: 202,
    prepare: async () => ({
      call: (visitor) => visitor.call('POST', '/auth/email/verification'),
      visitor: (await createUser()).api,
      other: (await createUser()).api,
    }),
  },
  {
    route: 'feedback',
    limit: 10,
    allowed: 204,
    prepare: async () => ({
      call: (visitor) => visitor.call('POST', '/feedback', { message: 'The board is slow' }),
      visitor: (await createUser()).api,
      other: (await createUser()).api,
    }),
  },
  {
    route: 'uploads',
    limit: 20,
    allowed: 201,
    prepare: async () => {
      const job = await createJob(await createCompany(), { cvMode: 'required' });
      const file = { purpose: 'cv', originalName: 'cv.pdf', contentType: 'application/pdf', sizeBytes: 1000 };
      return { call: (visitor) => visitor.call('POST', `${job.publicPath}/uploads`, file) };
    },
  },
  {
    route: 'submit',
    limit: 5,
    allowed: 201,
    prepare: async () => {
      const job = await createJob(await createCompany());
      return { call: (visitor) => visitor.call('POST', `${job.publicPath}/applications`, submission()) };
    },
  },
];

test.describe('the limits', { tag: '@limits' }, () => {
  for (const { route, limit, allowed, prepare } of LIMITS) {
    test(`${route}: ${limit} calls per 10 minutes, for each visitor`, async () => {
      const { call, visitor = new ApiClient(), other = new ApiClient() } = await prepare();

      const statuses: number[] = [];
      for (let count = 1; count <= limit; count++) statuses.push((await call(visitor)).status);
      expect(statuses).toEqual(Array(limit).fill(allowed));

      expect((await call(visitor)).status).toBe(429);
      const wait = Number(visitor.lastHeaders.get('retry-after'));
      expect(wait).toBeGreaterThan(TEN_MINUTES - 60);
      expect(wait).toBeLessThanOrEqual(TEN_MINUTES);

      expect((await call(other)).status).toBe(allowed);
    });
  }

  /**
   * These calls count against the address of this computer, and stay counted until the API stops. So
   * they use a route that no other test calls without a visitor address, and they expect only the last
   * call to be refused: with `--repeat-each` the first ones are refused too.
   */
  const FORGOT = '/auth/password/forgot';
  const askFrom = async (headers: Record<string, string>) => {
    const response = await fetch(`${API_URL}/api${FORGOT}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...headers },
      body: JSON.stringify({ email: nobody() }),
    });
    return response.status;
  };

  for (const [title, secret] of [
    ['no secret', {}],
    ['a wrong secret', { 'x-internal-secret': 'not-the-secret' }],
  ] as const) {
    test(`an invented address with ${title} is ignored`, async () => {
      let last = 0;
      for (let count = 1; count <= 6; count++) last = await askFrom({ 'x-client-ip': newVisitorAddress(), ...secret });
      expect(last).toBe(429);

      // The computer is blocked, but not the visitors it speaks for.
      expect(await askFrom(apiVisitorHeaders(newVisitorAddress()))).toBe(202);
    });
  }
});
