/**
 * Every person in a test has an address of their own: sign-up and submit allow 5 calls per 10 minutes
 * per visitor. It must be IPv4, because the limiter ignores anything that isn't an IP address and
 * counts IPv6 by subnet (apps/api/src/common/trusted-client-throttler.guard.ts).
 */
import { randomInt } from 'node:crypto';
import { INTERNAL_API_SECRET } from '../setup/settings.ts';

export function newVisitorAddress(): string {
  return [randomInt(1, 224), randomInt(256), randomInt(256), randomInt(1, 255)].join('.');
}

/** For calls straight to the API. */
export const apiVisitorHeaders = (address: string) => ({ 'x-client-ip': address, 'x-internal-secret': INTERNAL_API_SECRET });

/** For a browser context: `next start` keeps it, and the web app passes the address on to the API. */
export const browserVisitorHeaders = (address: string) => ({ 'x-forwarded-for': address });
