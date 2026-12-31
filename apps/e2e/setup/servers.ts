/** The API and the web app as processes. A test may start another API with `startServer(apiServer({ PORT: ... }, 'name'))`. */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdirSync, openSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../../scripts/local-db.mjs';
import { isPortInUse, waitUntil } from './ports.ts';
import { apiEnv, fullApiEnv, WEB_URL, webEnv } from './settings.ts';
import { sharedFolder } from './shared-folder.ts';

export interface ServerSpec {
  name: string;
  /** Answers with a success once the server is ready. */
  readyUrl: string;
  args: string[];
  cwd: string;
  env: Record<string, string>;
}

export interface RunningServer {
  /** Resolves when the process ends, whoever ended it. */
  exited: Promise<void>;
  lastLogLines(): string;
  stop(): Promise<void>;
}

const START_TIMEOUT_MS = 60_000;

export function apiServer(env: Record<string, string> = {}, name = 'api'): ServerSpec {
  // An empty folder: dotenv would fill any variable missing here from the .env in the working folder.
  const cwd = join(sharedFolder(), 'api-working-folder');
  mkdirSync(cwd, { recursive: true });
  const all = { ...apiEnv, ...env };
  return { name, readyUrl: `http://localhost:${all.PORT}/api/health`, args: [join(ROOT, 'apps/api/dist/main.js')], cwd, env: all };
}

/** The second API, for which the Beta is full. Its `cwd` and `env` also suit a command of the API. */
export const fullApiServer = (): ServerSpec => apiServer(fullApiEnv, 'full-api');

export function webServer(): ServerSpec {
  const cwd = join(ROOT, 'apps/web');
  const next = join(cwd, 'node_modules/next/dist/bin/next');
  return { name: 'web', readyUrl: `${WEB_URL}/sign-in`, args: [next, 'start', '--port', new URL(WEB_URL).port], cwd, env: webEnv };
}

/** What a program needs from this computer. Anything else in the shell could hide a variable that settings.ts forgot. */
const SYSTEM_VARIABLES = /^(path|pathext|systemroot|systemdrive|windir|comspec|temp|tmp|tmpdir|home|userprofile|appdata|localappdata|lang|tz)$/i;
export const systemEnv = () => Object.fromEntries(Object.entries(process.env).filter(([name]) => SYSTEM_VARIABLES.test(name)));

/** Resolves once the server answers. Otherwise throws with its last log lines. */
export async function startServer(spec: ServerSpec): Promise<RunningServer> {
  const port = Number(new URL(spec.readyUrl).port);
  if (await isPortInUse(port)) throw new Error(`Could not start "${spec.name}": port ${port} is already in use.`);

  const logs = join(sharedFolder(), 'logs');
  mkdirSync(logs, { recursive: true });
  const logFile = join(logs, `${spec.name}.log`);
  const log = openSync(logFile, 'w');
  const child = spawn(process.execPath, spec.args, { cwd: spec.cwd, env: { ...systemEnv(), ...spec.env }, stdio: ['ignore', log, log] });
  const hasExited = () => child.exitCode !== null || child.signalCode !== null;

  const server: RunningServer = {
    exited: once(child, 'exit').then(() => undefined),
    lastLogLines: () => `Last lines of ${logFile}:\n${readFileSync(logFile, 'utf8').trimEnd().split('\n').slice(-60).join('\n')}`,
    async stop() {
      if (hasExited()) return;
      child.kill();
      await server.exited;
    },
  };
  try {
    await waitUntil(
      `${spec.readyUrl} didn't answer`,
      async () => {
        if (hasExited()) throw new Error(`it ended with exit code ${child.exitCode}`);
        return fetch(spec.readyUrl, { signal: AbortSignal.timeout(5_000) }).then((response) => response.ok, () => false);
      },
      START_TIMEOUT_MS,
    );
  } catch (error) {
    await server.stop();
    throw new Error(`Could not start "${spec.name}": ${(error as Error).message}\n${server.lastLogLines()}`);
  }
  return server;
}
