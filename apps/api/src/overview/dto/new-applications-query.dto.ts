import { NEW_APPLICATIONS_SHOWN, newApplicationsSortSchema } from '@repo/shared';
import { z } from 'zod';

/**
 * The query of `GET companies/:companySlug/overview/new-applications`, validated by
 * StandardSchemaValidationPipe via `@Query({ schema })`. `after` is the id of the last row already
 * listed, and `sort` must stay the same from one read to the next. API-only, so it lives here
 * rather than in @repo/shared, as `auth/dto/oidc-login.dto.ts` does.
 */
export const newApplicationsQuerySchema = z.strictObject({
  after: z.uuid().optional(),
  // A query string holds text only, hence `coerce`.
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(NEW_APPLICATIONS_SHOWN)
    .default(NEW_APPLICATIONS_SHOWN),
  sort: newApplicationsSortSchema.optional(),
});

export type NewApplicationsQueryDto = z.output<
  typeof newApplicationsQuerySchema
>;
