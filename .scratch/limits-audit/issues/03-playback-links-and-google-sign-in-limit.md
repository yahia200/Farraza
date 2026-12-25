# 03: Longer playback links and a Google sign-in limit

**What to build:** Video and audio view links last 1 hour so playing and seeking keep working; every other link stays at 5 minutes. Starting a Google sign-in is limited to 20 per 10 minutes per visitor. Spec stories 16, 17, 32.

**Blocked by:** None (can start immediately)

**Status:** resolved

- [x] A video or audio view link lasts 1 hour, decided from the content type, and the response reports that lifetime
- [x] Image and document views and all downloads still last 5 minutes
- [x] Existing storage tests cover both lifetimes
- [x] The Google sign-in start route carries the limit, like the other sign-in routes

## Comments

- `viewUrlTtlSeconds` in `apps/api/src/storage/storage.ts` decides the lifetime from the stored content type; the response reports the same number.
- A visitor over the Google limit is sent to the sign-in page with the existing "too many attempts" message (`apps/web/lib/oidc.ts`); no web change was needed.
- References: `expiresIn`, `apps/api/node_modules/@aws-sdk/s3-request-presigner/README.md`; `@Throttle`, `apps/api/node_modules/@nestjs/throttler/README.md`.

Browser and API check, 2026-12-25, merged branch against a local Postgres and RustFS with every web-to-API request logged:

- Signed links: 3600 seconds for a video view, 300 for document and image views and for every download, equal to what the response reports. The 21st Google sign-in start in 10 minutes answers 429.
