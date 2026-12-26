import { defineConfig, devices } from '@playwright/test';
import { whenRunEnds } from './setup/run-lifetime.ts';
import { API_URL, EMBEDDER_URL, PROXY_URL, WEB_URL } from './setup/settings.ts';

whenRunEnds(() => process.exit(1));

/** Each one reports its own failure to start, with its log, before Playwright's time runs out. */
const server = (name: string, url: string) => ({ name, url, command: `node setup/serve.ts ${name}`, timeout: 90_000 });

export default defineConfig({
  testDir: 'tests',
  outputDir: 'test-results',
  fullyParallel: true,
  forbidOnly: true,
  retries: 0,
  reporter: [['list'], ['json', { outputFile: 'test-results/results.json' }]],
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    server('embedder', EMBEDDER_URL),
    server('api', `${API_URL}/api/health`),
    server('proxy', `${PROXY_URL}/api/health`),
    server('web', `${WEB_URL}/sign-in`),
  ],
});
