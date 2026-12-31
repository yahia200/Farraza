/**
 * Runs the command that lets people in from the Waiting list, as the owner of Farraza does, with the
 * settings of the second API. It takes whoever waits longest in the whole test database, so a test
 * first makes its own people wait longer (`makeWaitLonger` in ageing.ts).
 */
import { execFile } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';
import { fullApiServer, systemEnv } from '../setup/servers.ts';

const COMMAND = join(ROOT, 'apps/api/dist/companies/waiting-list/let-in.main.js');

/** `output` is everything it printed, warnings and errors too. */
export function letIn(...args: string[]): Promise<{ code: number | null; output: string }> {
  const { cwd, env } = fullApiServer();
  return new Promise((resolve) => {
    const child = execFile(process.execPath, [COMMAND, ...args], { cwd, env: { ...systemEnv(), ...env } }, (_error, stdout, stderr) =>
      resolve({ code: child.exitCode, output: stdout + stderr }),
    );
  });
}
