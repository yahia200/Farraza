# 09: Re-check button ready after one request

**What to build:** The Re-check status carries the count of Applications needing a Re-check when no run is active, so the Settings tab asks once. Spec story 28.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] Opening Settings makes one Re-check request
- [x] The count is not computed on polls during a run, and the polling interval is unchanged
- [x] After a run finishes or Requirements are saved, the button shows the fresh count
- [x] Re-check tests cover status with and without a count

## Comments

Ticked from the code and the tests; not yet checked in a browser.

Decisions the spec did not settle:

- `count` is part of the idle shape of `recheckStatusSchema` (`packages/shared/src/recheck-progress.ts`), so it is required when idle and absent when running. Every idle answer carries it, including the one `POST .../recheck` gives.
- `recheckButton` now takes `{ status, starting }`, with `status: null` for "nothing read yet", instead of a separate `count`.
- `RecheckService.status` reads the Requirements with `RecheckRepository.findCurrentRequirements` only for an idle answer, rather than switching to `getWithRequirements`, so a poll during a run costs what it did before.
- `POST` with nothing to check answers `{ state: 'idle', lastRun: null, count: 0 }` directly instead of calling `status`, so it does not count twice.
- `GET .../recheck` (`{ count }`) is kept, though the web app no longer calls it. The `getRecheckCount` Server Action is deleted. Removing the route is a separate call.

References: Zod discriminated unions, https://zod.dev/api#discriminated-unions (installed types: `packages/shared/node_modules/zod/v4/classic/schemas.d.ts`); BullMQ job state and progress usage is unchanged.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- Opening Settings made one Re-check request (`status`), and the button showed its count.
