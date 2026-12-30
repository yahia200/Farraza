/**
 * Calls every GET route of the built API against `farraza_scale` and records what each one costs the
 * database: statements, rows read, index entries, shared buffers, time and response size.
 *
 *   node measure.mjs <out.json> [previous.json]     (needs `pnpm --filter api build` and scale-db.mjs)
 *
 * Every statement's real plan comes from Postgres's auto_explain, switched on for this database only
 * while the script runs (https://www.postgresql.org/docs/17/auto-explain.html). Routes are read from
 * the controllers, so a new one is measured, or listed under `notMeasured`, without editing this file.
 */
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { globSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { API_DIR, DB, container, dbUrl, psql, run } from './lib.mjs';

const [out, previousPath] = process.argv.slice(2);
if (!out) throw new Error('Usage: node measure.mjs <out.json> [previous.json]');
const PORT = 3151;
const QUEUE_DB = `${DB}_queue`; // BullMQ polls all the time, so it gets a database that isn't logged.
const SECRET = 'audit-only-internal-secret';
const PASSWORD = 'audit-only-password-1'; // For two users of the scratch database, deleted on each run.
const ROLES = ['owner', 'interviewer'];

// --- Routes, from the @Controller and @Get decorators -------------------------------------------
const routes = globSync('src/**/*.controller.ts', { cwd: API_DIR }).flatMap((file) => {
  const source = readFileSync(join(API_DIR, file), 'utf8');
  const base = source.match(/@Controller\((?:'([^']*)')?\)/)?.[1] ?? '';
  return [...source.matchAll(/@Get\((?:'([^']*)')?\)/g)].map(([, path]) => ['', base, path].filter((p, i) => !i || p).join('/'));
});

// --- The large tenant's ids ---------------------------------------------------------------------
const [applicationId, fileId] = psql(DB, `
  SELECT a.id, f.id FROM applications a JOIN jobs j ON j.id = a.job_id JOIN companies c ON c.id = a.company_id
  JOIN files f ON f.application_id = a.id
  WHERE c.slug = 'company-1' AND j.slug = 'job-1' AND a.status = 'active' ORDER BY a.id LIMIT 1`).split('|');
const params = { companySlug: 'company-1', jobSlug: 'job-1', applicationId, fileId };
const fill = (route) => route.replace(/:(\w+)/g, (match, name) => params[name] ?? match);

// An earlier run's users and sessions go first, so every run reads the same number of rows.
psql(DB, `DELETE FROM users WHERE email LIKE 'audit-%@scale.example'; VACUUM users, sessions, memberships;`);

// --- The API, with settings of its own so no .env value is needed (dotenv never overrides them) --
if (psql('postgres', `SELECT 1 FROM pg_database WHERE datname = '${QUEUE_DB}'`) === '') psql('postgres', `CREATE DATABASE ${QUEUE_DB}`);
const url = `http://localhost:${PORT}`;
const api = spawn(process.execPath, ['dist/main.js'], {
  cwd: API_DIR,
  stdio: ['ignore', 'pipe', 'pipe'],
  env: {
    ...process.env, NODE_ENV: 'development', PORT, DATABASE_URL: dbUrl(DB), QUEUE_DATABASE_URL: dbUrl(QUEUE_DB),
    APP_URL: 'http://localhost:3000', INTERNAL_API_SECRET: SECRET, SMTP_URL: 'smtp://127.0.0.1:9',
    S3_BUCKET: 'audit', S3_ENDPOINT: 'http://127.0.0.1:9', S3_REGION: 'auto', S3_ACCESS_KEY: 'audit', S3_SECRET_KEY: 'audit',
    S3_PUBLIC_BUCKET: 'audit', S3_PUBLIC_URL: 'http://127.0.0.1:9', GOOGLE_CLIENT_ID: 'audit', GOOGLE_CLIENT_SECRET: 'audit',
    EMBEDDING_PROVIDER: 'ollama', EMBEDDING_BASE_URL: 'http://127.0.0.1:9', EMBEDDING_MODEL: 'scale-model',
  },
});
let apiLog = '';
api.stdout.on('data', (chunk) => (apiLog += chunk));
api.stderr.on('data', (chunk) => (apiLog += chunk));

let visitor = 0;
/** Each call is a new visitor, so the rate limits never answer in place of the route. */
const call = (path, init = {}) => {
  visitor += 1;
  const headers = { 'content-type': 'application/json', 'x-internal-secret': SECRET, 'x-client-ip': `10.0.${visitor >> 8}.${visitor & 255}` };
  return fetch(`${url}/api${path}`, { redirect: 'manual', ...init, headers: { ...headers, ...init.headers } });
};

/** Signs up a Member of company-1 with this role. Returns its session cookie. */
async function signUp(role) {
  const body = { email: `audit-${role}@scale.example`, password: PASSWORD };
  const response = await call('/auth/sign-up', { method: 'POST', body: JSON.stringify({ name: `Audit ${role}`, ...body }) });
  if (!response.ok) throw new Error(`Could not sign up the ${role}: ${response.status} ${await response.text()}`);
  psql(DB, `INSERT INTO memberships (user_id, company_id, role, applications_seen_before)
    SELECT u.id, c.id, '${role}', now() - interval '30 days' FROM users u, companies c
    WHERE u.email = '${body.email}' AND c.slug = 'company-1'`);
  return response.headers.getSetCookie().map((cookie) => cookie.split(';')[0]).join('; ');
}

// --- Plans ----------------------------------------------------------------------------------------
/** Rows read by scans (rows a filter removed included), and entries read by bitmap index scans. */
function readPlan(node, total) {
  const loops = node['Actual Loops'] ?? 0;
  const rows = ((node['Actual Rows'] ?? 0) + (node['Rows Removed by Filter'] ?? 0) + (node['Rows Removed by Index Recheck'] ?? 0)) * loops;
  if (node['Node Type'] === 'Bitmap Index Scan') total.indexEntries += rows;
  else if (node['Relation Name']) total.rows += rows;
  for (const child of node.Plans ?? []) readPlan(child, total);
  return total;
}

const results = [];
const notMeasured = [];
const since = new Date(Date.now() - 1000).toISOString();
try {
  for (let i = 0; ; i++) {
    if (api.exitCode !== null || i > 100) throw new Error(`The API did not start:\n${apiLog.slice(-3000)}`);
    if (await fetch(`${url}/api/health`).then((r) => r.ok, () => false)) break;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  const cookies = {};
  for (const role of ROLES) cookies[role] = await signUp(role);
  // A warm pool: these connections open before logging starts, so they are closed to pick it up.
  psql(DB, `LOAD 'auto_explain'; ${Object.entries({
    session_preload_libraries: 'auto_explain', 'auto_explain.log_min_duration': '0', 'auto_explain.log_analyze': 'on',
    'auto_explain.log_buffers': 'on', 'auto_explain.log_timing': 'off', 'auto_explain.log_format': 'json',
  }).map(([key, value]) => `ALTER DATABASE ${DB} SET ${key} = '${value}';`).join(' ')}
    SELECT count(pg_terminate_backend(pid)) FROM pg_stat_activity WHERE datname = '${DB}' AND pid <> pg_backend_pid()`);
  await new Promise((resolve) => setTimeout(resolve, 300));

  // One psql session writes a marker statement into the log before each request, to tell them apart.
  const marker = spawn('docker', ['exec', '-i', container(), 'psql', '-U', 'hiring', '-d', DB, '-qAt'], { stdio: ['pipe', 'pipe', 'inherit'] });
  const mark = async (label) => {
    marker.stdin.write(`SELECT 'audit-marker:${label}';\n`);
    await once(marker.stdout, 'data');
  };
  await call('/users/me', { headers: { cookie: cookies.owner } }).catch(() => {}); // Reconnects the pool.

  for (const route of routes) {
    if (/:/.test(fill(route))) { notMeasured.push({ route, why: 'no value for a parameter' }); continue; }
    for (const role of route.startsWith('/public') || route === '/health' ? ['visitor'] : ROLES) {
      // Twice: the first call warms Postgres's cache, the second is recorded.
      await call(fill(route), { headers: { cookie: cookies[role] ?? '' } });
      await mark(results.length);
      const started = performance.now();
      const response = await call(fill(route), { headers: { cookie: cookies[role] ?? '' } });
      const body = await response.arrayBuffer();
      const ms = performance.now() - started;
      await mark('end');
      if (!response.ok) { notMeasured.push({ route, role, why: `answered ${response.status}` }); continue; }
      results.push({ route, role, ms: Math.round(ms), bytes: body.byteLength });
    }
  }
  marker.stdin.end();
} finally {
  api.kill();
  psql(DB, `ALTER DATABASE ${DB} RESET ALL`);
}

// --- Split the log by marker -----------------------------------------------------------------------
await new Promise((resolve) => setTimeout(resolve, 300));
// Postgres logs to stderr, which `docker logs` passes on as stderr.
const logs = spawn('docker', ['logs', '--since', since, container()], { stdio: ['ignore', 'pipe', 'pipe'] });
let text = '';
logs.stdout.on('data', (chunk) => (text += chunk));
logs.stderr.on('data', (chunk) => (text += chunk));
await once(logs, 'close');

let current = null;
for (const [, duration, json] of text.matchAll(/LOG: {2}duration: ([\d.]+) ms {2}plan:\r?\n((?:\t.*(?:\r?\n|$))+)/g)) {
  const plan = JSON.parse(json);
  const label = plan['Query Text'].match(/audit-marker:(\w+)/)?.[1];
  if (label) { current = label === 'end' ? null : results[Number(label)]; if (current) current.queries = []; continue; }
  const read = readPlan(plan.Plan, { rows: 0, indexEntries: 0 });
  current?.queries.push({
    ...read, buffers: (plan.Plan['Shared Hit Blocks'] ?? 0) + (plan.Plan['Shared Read Blocks'] ?? 0),
    ms: Number(duration), sql: plan['Query Text'].replace(/\s+/g, ' '), params: plan['Query Parameters']?.slice(0, 300),
  });
}
const sum = (list, key) => Math.round(list.reduce((total, item) => total + item[key], 0) * 10) / 10;
for (const result of results) {
  const queries = result.queries ?? [];
  Object.assign(result, {
    statements: queries.length, rows: sum(queries, 'rows'), indexEntries: sum(queries, 'indexEntries'),
    buffers: sum(queries, 'buffers'), dbMs: sum(queries, 'ms'), queries,
  });
}

// --- Report ------------------------------------------------------------------------------------------
const commit = run('git', ['rev-parse', '--short', 'HEAD'], { cwd: API_DIR }).trim();
writeFileSync(out, JSON.stringify({ commit, measuredAt: new Date().toISOString(), notMeasured, results }, null, 1));
const previous = previousPath ? JSON.parse(readFileSync(previousPath, 'utf8')) : null;
const KEYS = ['statements', 'rows', 'indexEntries', 'buffers', 'dbMs', 'bytes'];
console.log(`Measured at ${commit}${previous ? `, against ${previous.commit} in brackets` : ''}. ms is one local request.\n`);
console.log(`| Route | Role | ${KEYS.join(' | ')} | ms |\n|---|---|${'---|'.repeat(KEYS.length + 1)}`);
for (const result of [...results].sort((a, b) => b.buffers - a.buffers)) {
  const before = previous?.results.find((item) => item.route === result.route && item.role === result.role);
  const cells = KEYS.map((key) => (before && before[key] !== result[key] && key !== 'dbMs' ? `${result[key]} (${before[key]})` : result[key]));
  console.log(`| ${result.route} | ${result.role} | ${cells.join(' | ')} | ${result.ms} |`);
}
for (const { route, role, why } of notMeasured) console.log(`\nNot measured: ${route}${role ? ` as ${role}` : ''} (${why})`);
