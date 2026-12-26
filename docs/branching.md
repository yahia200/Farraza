# Branches

| Branch | What it holds | What a push does |
|---|---|---|
| `main` | Production. Only what is ready to run for users. | Cloud Build deploys the API (trigger `api-main-change`, see `docs/deploy.md`) and Vercel deploys the web app. |
| `staging` | Finished work, combined and checked before it reaches production. Long-lived: never delete it or force-push it. | No staging server or database is set up. Vercel may build a preview of the web app. |
| `<type>/<name>` | One piece of work (`feat/`, `fix/`, `docs/` and so on). | Nothing to rely on. Delete it once merged. |

## Flow

1. Start from `staging`:

   ```bash
   git switch staging && git pull
   git switch -c feat/my-change
   ```

2. Merge the branch into `staging`, directly or through a pull request with `staging` as its base.
3. Check `staging`:

   ```bash
   pnpm check && pnpm build
   ```

   `pnpm check` runs lint, type checks and the existing tests on a fresh build of `packages/shared`. `pnpm build` adds the production builds of both apps, which `pnpm check` doesn't make.

4. Release by merging `staging` into `main`. A pull request shows what is going out. If the release changes the database, apply the change in the order it needs (for example: add a column, ship the API, backfill, ship the web app).

## Urgent fixes

Branch from `main`, merge into `main`, then merge `main` into `staging` straight away so the two don't drift:

```bash
git switch staging && git pull && git merge main && git push
```

## Not set up yet

- A staging deployment (API, web and its own database). Until there is one, `staging` is checked locally, and a change that needs the database is tried against a development database.
- Branch protection on GitHub for `main` and `staging`.
