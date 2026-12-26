import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { assertLockHeld, LockHeldError, takeLock } from './lock.ts';

let folder: string;
let file: string;
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'farraza-e2e-lock-'));
  file = join(folder, 'lock.json');
});
afterEach(() => rmSync(folder, { recursive: true, force: true }));

const heldBy = (pid: number) => JSON.stringify({ pid, startedAt: '2026-12-26T10:00:00.000Z', checkout: 'D:/other' });
const minutesAgo = (minutes: number) => new Date(Date.now() - minutes * 60_000);

describe('the lock', () => {
  it('names its holder and is gone after release', () => {
    const lock = takeLock(file);
    expect(JSON.parse(readFileSync(file, 'utf8'))).toMatchObject({ pid: process.pid });
    lock.release();
    expect(existsSync(file)).toBe(false);
  });

  it('refuses a second run while the first is alive', () => {
    writeFileSync(file, heldBy(process.pid));
    expect(() => takeLock(file)).toThrow(LockHeldError);
    expect(() => takeLock(file)).toThrow(/another E2E run is in progress/);
    expect(JSON.parse(readFileSync(file, 'utf8')).checkout).toBe('D:/other');
  });

  it('takes over a lock whose process is gone', () => {
    const { pid } = spawnSync(process.execPath, ['-e', '']);
    writeFileSync(file, heldBy(pid));
    takeLock(file);
    expect(JSON.parse(readFileSync(file, 'utf8')).pid).toBe(process.pid);
  });

  it('takes over a lock nobody renewed, whose process number now belongs to another program', () => {
    writeFileSync(file, heldBy(process.pid));
    utimesSync(file, minutesAgo(10), minutesAgo(10));
    expect(() => takeLock(file)).not.toThrow();
  });

  it('does not release a lock that another run has taken over', () => {
    const lock = takeLock(file);
    writeFileSync(file, heldBy(process.pid + 1));
    lock.release();
    expect(existsSync(file)).toBe(true);
  });

  it('stops a run whose lock another one has taken over, and names that run', () => {
    takeLock(file);
    expect(() => assertLockHeld()).not.toThrow();
    writeFileSync(file, heldBy(process.pid + 1));
    expect(() => assertLockHeld()).toThrow(new RegExp(`lost its lock.*process ${process.pid + 1} .*D:/other`, 'i'));
  });

  it('stops a run whose lock is gone, and one that has none', () => {
    const lock = takeLock(file);
    rmSync(file);
    expect(() => assertLockHeld()).toThrow(/lost its lock/);
    lock.release();
    expect(() => assertLockHeld()).toThrow(/has no lock/);
  });
});
