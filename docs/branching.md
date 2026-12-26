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

   Before `staging` goes to `main`, also run:

   ```bash
   pnpm e2e --release
   ```

   This builds a local database from the contract on `origin/main`, upgrades it to `staging`'s contract, shows the plan, and runs every end-to-end test on it. Commit first: a run with uncommitted changes isn't recorded.

   - **Old data.** Every green full run (`pnpm e2e` with no other argument) keeps a copy of its database in `.e2e/` of the main checkout, one per version of the schema. When a copy fits `main`'s contract, the upgrade is tried on its rows. Otherwise the run says that no old data was tested.
   - **It stops before the tests** when the upgrade would lose data, or when a new required column has no default. In the second case Prisma would put an invented value such as `''` in the old rows. Nothing is applied. Split such a change over two releases, or decide by hand what happens to the old rows.
   - **Not covered:** backfill scripts, and the change to production's own database. You still apply that by hand.

4. Check that what you are about to push has passed a release run:

   ```bash
   pnpm e2e --status
   ```

   It compares files, not commits, so a merge commit with the same files still matches. Markdown files, `docs/`, `.scratch/`, `.trail/` and `.claude/` don't count. Claude runs it before any push to `main`. When there is no match it tells the owner, who decides: it doesn't block the push.

5. Release by merging `staging` into `main`. A pull request shows what is going out. If the release changes the database, apply the change in the order it needs (for example: add a column, ship the API, backfill, ship the web app).

## Urgent fixes

Branch from `main` and run the main journey and the tests of the area you fixed (the areas are the tags in `apps/e2e/tests/`):

```bash
pnpm e2e --grep "@smoke|@<area>"
```

A full release run isn't needed for an urgent fix. `pnpm e2e --status` then finds no match; Claude runs it anyway and says so before the push.

Merge into `main`, then merge `main` into `staging` straight away so the two don't drift:

```bash
git switch staging && git pull && git merge main && git push
```

## Remove a worktree

Whoever made a worktree removes it once its branch is merged into `staging` or its work is dropped. Each one holds about 100,000 files. Leave the worktrees of other sessions alone, and wait while an end-to-end test is running (`.e2e/lock.json` in the main checkout): the deleting slows it down.

From the main checkout, in PowerShell:

1. Undo the one tracked file that `pnpm install` changes, then let Git remove the worktree:

   ```powershell
   git -C .claude/worktrees/<name> checkout -- .claude/skills/.gitignore
   git worktree remove .claude/worktrees/<name>
   ```

   "Contains modified or untracked files" means that something in it isn't saved. Stop there: commit it, or ask the owner. `--force` would delete it. "Cannot remove a locked working tree" means that an agent may still be using it: once that agent is done, run `git worktree unlock` on it and try again.

2. Delete the folder that Git leaves behind. Git stops at paths over 260 characters ("Filename too long") and at pnpm's linked folders, but forgets the worktree all the same, sometimes without an error. This needs the full path:

   ```powershell
   cmd /c rd /s /q "\\?\D:\Side Projects\Farraza\.claude\worktrees\<name>"
   ```

3. Check that `git worktree list` and the folder `.claude/worktrees/` no longer show it.

Git's side of this: https://git-scm.com/docs/git-worktree

## Not set up yet

- A staging deployment (API, web and its own database). Until there is one, `staging` is checked locally, and a change that needs the database is tried against a development database.
- Branch protection on GitHub for `main` and `staging`.
