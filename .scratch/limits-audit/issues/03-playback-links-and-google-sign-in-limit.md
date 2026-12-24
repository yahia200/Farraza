# 03: Longer playback links and a Google sign-in limit

**What to build:** Video and audio view links last 1 hour so playing and seeking keep working; every other link stays at 5 minutes. Starting a Google sign-in is limited to 20 per 10 minutes per visitor. Spec stories 16, 17, 32.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] A video or audio view link lasts 1 hour, decided from the content type, and the response reports that lifetime
- [ ] Image and document views and all downloads still last 5 minutes
- [ ] Existing storage tests cover both lifetimes
- [ ] The Google sign-in start route carries the limit, like the other sign-in routes
