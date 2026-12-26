/** One E2E run at a time on this computer: a second one would drop the first one's database. */
import { readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';
import { sharedFolder } from './shared-folder.ts';

/** The exit code of a run that stopped because of the lock, so that a caller can wait and try again. */
export const LOCK_HELD_EXIT_CODE = 75;
const RENEW_EVERY_MS = 5_000;
/** Windows gives a dead process's number to a new one, so an old lock counts as left behind. */
const LEFT_BEHIND_AFTER_MS = 2 * 60_000;

interface Holder {
  pid: number;
  startedAt: string;
  checkout: string;
}

export class LockHeldError extends Error {
  constructor(holder: Holder | null) {
    const who = holder ? ` (process ${holder.pid}, started ${holder.startedAt}, from ${holder.checkout})` : '';
    super(`another E2E run is in progress${who}. Wait for it to end, then try again.`);
  }
}

export function isRunning(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM';
  }
}

/** Takes the lock or throws `LockHeldError`. It is renewed until `release`, or until this process ends. */
export function takeLock(file = join(sharedFolder(), 'lock.json')): { release(): void } {
  if (!create(file)) {
    const holder = read(file);
    const renewedAt = statSync(file, { throwIfNoEntry: false })?.mtimeMs ?? 0;
    const alive = Date.now() - renewedAt < LEFT_BEHIND_AFTER_MS && (!holder || isRunning(holder.pid));
    if (alive || !removeLeftBehind(file, holder) || !create(file)) throw new LockHeldError(read(file) ?? holder);
  }
  const renewal = setInterval(() => {
    const now = new Date();
    if (isOurs(file)) utimesSync(file, now, now);
  }, RENEW_EVERY_MS).unref();
  const release = () => {
    clearInterval(renewal);
    process.off('exit', release);
    if (isOurs(file)) rmSync(file, { force: true });
  };
  process.on('exit', release);
  return { release };
}

function create(file: string): boolean {
  const holder: Holder = { pid: process.pid, startedAt: new Date().toISOString(), checkout: ROOT };
  try {
    writeFileSync(file, JSON.stringify(holder), { flag: 'wx' });
    return true;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'EEXIST') return false;
    throw error;
  }
}

/** Null when it is gone, or so new that its text isn't there yet. */
function read(file: string): Holder | null {
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as Holder;
  } catch {
    return null;
  }
}

const isOurs = (file: string) => read(file)?.pid === process.pid;

/** Moves it away first: when two runs find the same old lock, the later one must not delete the winner's new one. */
function removeLeftBehind(file: string, expected: Holder | null): boolean {
  const aside = `${file}.${process.pid}`;
  try {
    renameSync(file, aside);
  } catch {
    return false;
  }
  if (read(aside)?.pid !== expected?.pid) {
    renameSync(aside, file);
    return false;
  }
  rmSync(aside, { force: true });
  return true;
}
