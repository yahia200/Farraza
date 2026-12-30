---
name: run-dev
description: Start Farraza's dev servers (web on :3000, API on :3001) against the local Docker database. Use to run, open or screenshot the app, when a local page can't reach the API, and to fill the local database with demo data.
---

# Run the dev servers

The API must only ever run against the **local** database. `apps/api/.env` may name a remote one, and everything done in the app is then written there, so step 3 is part of starting, not an extra.

## 1. Prepare

Something already listening on 3000 or 3001 belongs to the owner or another session: use it if it is this checkout's, otherwise ask the owner to stop it.

```powershell
docker compose up -d
pnpm --filter "@repo/shared" build
```

Mailpit staying stopped is normal: only the E2E suite uses it.

## 2. Start

With the Browser pane tools: `preview_start` with `api`, then with `web` (`.claude/launch.json`). Without them: `pnpm dev`, in the background.

The `launch.json` entries don't watch `packages/shared`; after a change there, run its build again.

## 3. Check that it is local

```powershell
(Invoke-WebRequest http://localhost:3001/api/health).StatusCode
$api = (Get-NetTCPConnection -State Listen -LocalPort 3001).OwningProcess | Select-Object -First 1
Get-NetTCPConnection -OwningProcess $api -State Established | Where-Object RemotePort -eq 5432 | Group-Object RemoteAddress | Select-Object Count, Name
(Invoke-WebRequest http://localhost:3000/sign-in).StatusCode
```

Done when both pages return 200 and every address listed is `::1` or `127.0.0.1`. An empty list proves nothing: request `/api/public/none` (a 404 is fine) and look again.

**Any other address: stop the API at once**, then tell the owner. `.env` files are theirs to edit: `DATABASE_URL` should be `postgres://hiring:hiring@localhost:5432/hiring`.

This checks the database only. Where uploads go depends on `S3_ENDPOINT` (locally `http://localhost:9000`).

## Missing tables or columns

This names the local database itself, so it can't reach the one in `.env`, and it leaves the migration refs alone:

```powershell
node --input-type=module -e "import { prisma, dbUrl } from './scripts/local-db.mjs'; console.log(await prisma(['db', 'update', '--db', dbUrl('hiring'), '--no-advance-ref', '--yes']))"
```

It refuses a change that would lose data and lists its questions. Take those to the owner.

## Demo data

```powershell
pnpm --filter api seed yahiaamr90@gmail.com
```

It fills the company Wizardlly, at `/dashboard/wizardlly`. The CVs go to the local bucket, so RustFS must be running; a database or bucket that is not on this machine is refused. It makes no embedding match scores: where Layer 3 is on, use Re-check on a job for those. Every run **deletes and rebuilds** that company's jobs, applications and candidates, so when it already exists, run this only if the owner asked for it. "No account for …" means that the owner has to sign up at `/sign-up` first.
