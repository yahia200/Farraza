# 08: The apply page opens without its color

**What to build:** When only the company's branding fails to load, public pages open without the color, so Applicants can still apply. Finding A-42. Spec story 30.

The catch goes **around** the cached read, not inside it, or "no color" would be cached for an hour. Framework signals are rethrown first.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] With only the branding request failing, the company page and the apply page open without the color
- [x] The failure is logged
- [x] Once branding works again, the color is back on the next load, not an hour later
- [x] An unknown company still ends in "not found"
- [x] Browser check with only the branding request failing; results recorded below

## Comments

Built: `getBrandingOrNull` in `apps/web/app/(public)/[companySlug]/layout.tsx`. There is no automated test (the spec allows none in the web app), and **nothing below has been seen in the real app yet**, so every box is open.

### What Next.js 16.5.3 does with an error thrown in a cached function

- **What the caller gets.** A rebuilt error. In development it keeps its name, message and stack. In production the message is generic and a `digest` links it to the original in the server log (`apps/web/node_modules/next/dist/docs/app/api-reference/directives/use-cache.md`, "Thrown errors").
- **Whether the failure is cached.** The docs page does not say. The built-in handler stores nothing when a read throws (read from the source, `next/dist/server/lib/cache-handlers/default.js`, the `catch` in `set`). Vercel's own cache was not tested.

### Measured in a throwaway app

A small app with the same two routes, layout, `'use cache: remote'` reads and cache settings, against a mock API. It is **not** the web app and not Vercel. The branding request failed with 500, 429 and a dropped connection (production build), and with 500 in development.

| Case | Result |
|---|---|
| Without the catch, branding fails (production) | Neither the layout nor the Job is in the HTML, still with status 200 |
| With it, branding fails | Company page and Job page open, no color; branding is asked for again on every load |
| Branding works again, very next load | The color is back, and then stays cached |
| Color already cached, then branding fails | The color stays; the API is not asked |
| Unknown company, branding answering 404 or failing | "Not found" both times |
| Server log in production | The original error with a digest, then our line with the same digest |

Our line can appear twice for one page load, with only one API request.

### Steps for the browser check

Save this outside the repo as `fail-branding.mjs`. It fails only the branding request, and can be switched while it runs.

```js
// API=http://localhost:3101 PORT=3199 node fail-branding.mjs
import http from 'node:http';
const { API, PORT } = process.env;
let mode = 'off';
http.createServer((req, res) => {
  const target = new URL(req.url, API);
  if (target.pathname.startsWith('/__branding/')) {
    mode = target.pathname.split('/')[2]; // off, 500, 429 or drop
    return void res.end(`branding: ${mode}\n`);
  }
  const fail = mode !== 'off' && /^\/api\/public\/[^/]+\/branding$/.test(target.pathname);
  console.log(req.method, target.pathname, fail ? `FAILED (${mode})` : '');
  if (fail) return void (mode === 'drop' ? req.socket.destroy() : res.writeHead(Number(mode)).end('{}'));
  const up = http.request(target, { method: req.method, headers: req.headers }, (reply) => {
    res.writeHead(reply.statusCode, reply.headers);
    reply.pipe(res);
  });
  up.on('error', () => req.socket.destroy());
  req.pipe(up);
}).listen(PORT);
```

Set the API's port in `API`. Start the web app with `API_URL=http://localhost:3199` on the command (it wins over `.env.local`: `environment-variables.md`, "Environment Variable Load Order"). Use a production build (`pnpm --filter web build`, then `start`), then repeat step 1 with `pnpm --filter web dev`.

The color is cached for an hour, so **switch the failure on before the first visit**. The local cache is in memory: restart the web server to empty it. Use a company with a color and an open Job, in a private window, and load by address or reload, not by clicking a link: a click keeps the frame that is already on screen.

| # | Do | Expect | Proves |
|---|---|---|---|
| 1 | Restart the web server. `curl localhost:3199/__branding/500`. Open `/{companySlug}`, then `/{companySlug}/{jobSlug}` | Both open on the plain background with a readable footer, no error page. The proxy shows `FAILED (500)` and 200 for the other reads | the `catch` and `return null` in `getBrandingOrNull` |
| 2 | On that apply page, fill in the form and send it | The application is received | Applicants can still apply (story 30) |
| 3 | Read the web server's output | "Could not load the branding of {companySlug}; showing the page without its color." In production, "Could not load the company's branding (HTTP 500)." with the same digest | the `console.error` line |
| 4 | `curl localhost:3199/__branding/off`, then reload once | The color is back on that load. Reload again: no new branding request in the proxy | the catch is outside `getBranding`, so "no color" was not cached |
| 5 | Repeat 1 and 4 with `/__branding/429`, then `/__branding/drop`, restarting the web server before each | The same | a refused and a lost request are treated alike |
| 6 | With `/__branding/500` on, open `/no-such-company` and `/no-such-company/some-job`. Repeat with `off` | "Not found" each time, never an open page or an error page | the page's own `notFound()`, which the catch does not touch |
| 7 | With `off`, load the page until the color shows, then `/__branding/500` and reload | The color stays, with no branding request | the cached read is still used |

`unstable_rethrow(error)` has no step: `getBranding` throws no Next.js signal today. It is there so that a later one is not swallowed.

On Vercel (ticket 17): after any failed branding read in the log, check that the color is back on a later load.

### Results

Checked on 26 December 2026 on `feat/audit-fixes` (`6a57482`): production build, headless Chrome, a throwaway database, local storage, and a proxy between the web app and the API to stop, delay or drop calls.

All steps pass for a 500, a 429 and a dropped connection: both pages open on the plain background, the failure is in the server log, the color is back on the very next load and then cached, and a cached color stays when branding fails. An application sent from the page without color was received. An unknown company or Job still ends in "not found". New companies were used in place of restarting the web server. Not repeated with `next dev`.
