import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { API_DIR, prisma, runAsync } from '../../../scripts/local-db.mjs';

const node = (script: string): [string, string[]] => [process.execPath, ['-e', script]];

describe('runAsync', () => {
  it('lets timers run while the program works, and returns what it printed', async () => {
    let ticks = 0;
    const timer = setInterval(() => ticks++, 10);
    const output = await runAsync(...node(`setTimeout(() => console.log('done'), 300)`));
    clearInterval(timer);
    expect(output).toBe('done\n');
    expect(ticks).toBeGreaterThan(3);
  });

  it('passes the input on', async () => {
    expect(await runAsync(...node('process.stdin.pipe(process.stdout)'), { input: 'SELECT 1' })).toBe('SELECT 1');
  });

  it('fails with the command and what it wrote to stderr', async () => {
    await expect(runAsync(...node(`console.error('no such image'); process.exit(3)`))).rejects.toThrow(/Command failed: .*\nno such image/);
    await expect(runAsync('no-such-program', [])).rejects.toThrow(/no-such-program/);
  });
});

describe('prisma', () => {
  let folder: string;
  beforeEach(() => {
    // In here, a config file can import `dotenv` and `prisma/config` as the real one does.
    folder = mkdtempSync(join(API_DIR, 'node_modules/.e2e-dotenv-'));
  });
  // Prisma leaves a process of its own behind for a moment, and Windows then keeps the folder it runs in.
  afterEach(() => rmSync(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

  it('loads no .env file from the folder it runs in', async () => {
    writeFileSync(join(folder, '.env'), 'MADE_UP=from-the-file\n');
    writeFileSync(
      join(folder, 'prisma.config.ts'),
      `import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { definePrismaConfig } from 'prisma/config';
import { defineConfig as ormConfig } from '@prisma/orm-postgres/config';

writeFileSync('seen.json', JSON.stringify({ madeUp: process.env.MADE_UP ?? null }));
export default definePrismaConfig({ orm: ormConfig({ contract: '../../src/prisma/contract.prisma' }) });
`,
    );
    // Nothing listens on port 1: the command fails, after it has read its config.
    await expect(prisma(['db', 'verify', '--db', 'postgres://nobody@localhost:1/farraza_e2e_none'], { cwd: folder })).rejects.toThrow();
    expect(JSON.parse(readFileSync(join(folder, 'seen.json'), 'utf8'))).toEqual({ madeUp: null });
  }, 30_000);
});
