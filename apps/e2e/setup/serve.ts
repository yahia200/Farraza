/** Runs one server of the setup until it is stopped: `node setup/serve.ts api|full-api|proxy|web|embedder`. Playwright starts these. */
import { startFakeEmbedder } from './fake-embedder.ts';
import { startFaultProxy } from './fault-proxy.ts';
import { whenRunEnds } from './run-lifetime.ts';
import { apiServer, fullApiServer, startServer, webServer, type RunningServer } from './servers.ts';
import { API_URL, EMBEDDER_URL, PROXY_URL } from './settings.ts';

const SERVERS = { api: apiServer, 'full-api': fullApiServer, web: webServer };

const name = process.argv[2];
let server: RunningServer | undefined;
whenRunEnds(() => void Promise.resolve(server?.stop()).finally(() => process.exit(1)));

try {
  if (name === 'embedder') {
    await startFakeEmbedder(Number(new URL(EMBEDDER_URL).port));
  } else if (name === 'proxy') {
    await startFaultProxy(Number(new URL(PROXY_URL).port), API_URL);
  } else if (name === 'api' || name === 'full-api' || name === 'web') {
    server = await startServer(SERVERS[name]());
    await server.exited;
    throw new Error(`"${name}" ended while the suite was running.\n${server.lastLogLines()}`);
  } else {
    throw new Error(`Unknown server "${name}".`);
  }
} catch (error) {
  console.error((error as Error).message);
  process.exit(1);
}
