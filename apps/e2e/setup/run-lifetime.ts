import { isRunning } from './lock.ts';

/** Set by run.ts for everything it starts. */
export const RUN_PID_VARIABLE = 'E2E_RUN_PID';

/**
 * Calls back when the run that started this process is gone. A killed run can't stop what it
 * started, and Windows leaves child processes running.
 */
export function whenRunEnds(callback: () => void): void {
  const pid = Number(process.env[RUN_PID_VARIABLE]);
  if (!pid) throw new Error('Start the suite with `pnpm e2e` from the repo root. It prepares the database and takes the lock.');
  const timer = setInterval(() => {
    if (isRunning(pid)) return;
    clearInterval(timer);
    callback();
  }, 500).unref();
}
