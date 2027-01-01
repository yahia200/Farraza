import { describe, expect, it } from 'vitest';
import { refreshesPublicPages } from './public-refresh.js';

describe('refreshesPublicPages', () => {
  it.each([200, 201, 204])('refreshes after a success (%i)', (status) => {
    expect(refreshesPublicPages(status)).toBe(true);
  });

  it('refreshes after a 409, which can mean an earlier try worked', () => {
    expect(refreshesPublicPages(409)).toBe(true);
  });

  it.each([500, 502, 503, 504])('refreshes after a server error (%i)', (status) => {
    expect(refreshesPublicPages(status)).toBe(true);
  });

  it('refreshes when no reply came back', () => {
    expect(refreshesPublicPages(null)).toBe(true);
  });

  // 414 and 431 answer an address or a cookie that is too long, before anyone checks who is asking.
  it.each([400, 401, 403, 404, 413, 414, 422, 429, 431])('leaves the pages alone after a clear refusal (%i)', (status) => {
    expect(refreshesPublicPages(status)).toBe(false);
  });

  it('refreshes after a request timeout (408), which does not say what happened', () => {
    expect(refreshesPublicPages(408)).toBe(true);
  });
});
