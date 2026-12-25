import { minutes } from '@nestjs/throttler';

/**
 * For `@Throttle` on the three public page reads (company, branding, Job): 1,000 requests a minute
 * instead of the global 100. A cached page can't say who is visiting, so the web app's reads all count
 * as one visitor, and one script trying made-up addresses could use up the limit for everyone.
 * Docs: apps/api/node_modules/@nestjs/throttler/README.md, "Customization" (`@Throttle()`)
 */
export const PUBLIC_READ_LIMIT = { default: { limit: 1000, ttl: minutes(1) } };
