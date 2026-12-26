import { describe, expect, it } from 'vitest';
import { runAsync } from '../../../scripts/local-db.mjs';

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
