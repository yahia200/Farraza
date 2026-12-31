# Deploying the API (Cloud Run)

The API image is the root `Dockerfile`. Cloud Run builds and deploys it through the GitHub connection set up in the Cloud Run console (continuous deployment), so there is no pipeline file in this repo. The gate before a new revision takes traffic is a **startup probe** set on the service.

## Before a release: new required variables

The API refuses to start when a required variable is missing (`docs/environment.md`), so set a new one on the service **before** the version that needs it is deployed (Cloud Run console: the service, **Containers** tab, **Variables & Secrets**, then **View diff & redeploy**. Docs: https://docs.cloud.google.com/run/docs/configuring/services/environment-variables).

- `MAX_COMPANIES`: how many companies may exist during the Beta, `20` at its start. The ones that exist already count. An older version ignores it. Changing it needs a new revision, not a code change.

## Letting people in from the Waiting list

Once the Beta is full, let people in instead of raising `MAX_COMPANIES`: a higher number is open to everyone, so newcomers could take the places of those who wait. Each person let in may create one company on top of the number, with no end date.

The command is `let-in` (`apps/api/src/companies/waiting-list/let-in.main.ts`), run by hand:

```bash
pnpm --filter api let-in -- --dry-run 5   # only lists them: changes and sends nothing
pnpm --filter api let-in -- 5             # lets in the 5 who wait longest, and emails them
pnpm --filter api let-in -- 0             # lets in nobody, and sends the emails that failed before
```

**It emails real people when it runs against production.** Do a dry run first, every time. Its first lines say which database it uses, how emails go out, and the link in them. The link must be on the address of the production web app, not on `localhost`.

Run it in production as a Cloud Run job from the API's image, with the service's variables and secrets (https://docs.cloud.google.com/run/docs/create-jobs, https://docs.cloud.google.com/run/docs/execute/jobs). Not tried yet: check the dry run's output closely the first time.

```bash
# Once, and again with the new image after a release that changes the command:
gcloud run jobs deploy let-in --image=IMAGE_URL --region=REGION --tasks=1 --max-retries=0 \
  --env-vars-file=FILE --set-secrets=... \
  --command=node --args=dist/companies/waiting-list/let-in.main.js,--dry-run,5
# Each time, first with --dry-run and then without:
gcloud run jobs execute let-in --region=REGION --wait --args=dist/companies/waiting-list/let-in.main.js,--dry-run,5
gcloud run jobs execute let-in --region=REGION --wait --args=dist/companies/waiting-list/let-in.main.js,5
```

- **`--max-retries=0` matters.** The command ends with an error code when an email failed. By default Cloud Run then starts it again, up to 3 times, and each time it would let in that many more people.
- **`PORT` has to be among the variables** (any number): the API's settings require it, and Cloud Run sets it only for services. `NODE_ENV=production` comes from the image, so a missing `SMTP_URL` stops the command.
- **Don't run it from your computer with only `DATABASE_URL` changed.** Everything else would come from `apps/api/.env`: without an `SMTP_URL` the emails are only printed but count as sent, and the link leads to `localhost`.

When it ends with an error, the last lines say which emails failed. Those people have their place already. Run it with `0` to send only what is due.

## The startup probe

Set it on the service, not in the repo (Cloud Run console: the service, **Containers** tab, **Health checks**, **Add health check**, type **Startup check**, probe type **HTTP**; then **View diff & redeploy**). Docs: https://docs.cloud.google.com/run/docs/configuring/healthchecks.

| Setting | Value | Why |
|---|---|---|
| Path | `/api/health` | All routes are under the `/api` prefix. The route asks the database (Prisma) and answers 500 if that fails. |
| Port | the container port the service uses (Cloud Run's `PORT`, 8080 unless changed) | The API listens on `PORT`. |
| Initial delay | 0 s | |
| Period | 10 s | |
| Timeout | 5 s | The docs: cannot exceed the period. |
| Failure threshold | 12 | Gives the container 120 s (threshold x period) to boot. The docs cap that window at 600 s. |

The same, from the command line (the form on the docs page is for `gcloud run deploy`; `services update` is not documented there):

```bash
gcloud run deploy SERVICE --image=IMAGE_URL --startup-probe httpGet.path=/api/health,httpGet.port=8080,initialDelaySeconds=0,periodSeconds=10,timeoutSeconds=5,failureThreshold=12
```

A response of 2xx or 3xx counts as success; anything else, or no answer within the timeout, is a failure. If the probe has not succeeded after threshold x period, Cloud Run shuts the container down.

## What this does and does not prove

- It proves the container boots, can reach the database with the environment the service actually has, and serves a request. A mistyped `DATABASE_URL` in production fails here.
- **Not verified:** the Cloud Run page does not say what happens to traffic when a new revision fails its startup probe, in particular that the previous revision keeps serving. Confirm it once on a deliberately broken deploy (for example a wrong `DATABASE_URL` on a throwaway revision) before relying on it.
- It does not check that features work: sign-in, Google OAuth, mail and storage are not exercised.
- The Layer 3 embedder is not checked; with it down, scoring ends as "not scored" without breaking the API.
