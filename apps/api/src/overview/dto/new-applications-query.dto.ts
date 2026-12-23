import { z } from 'zod';

/**
 * The query of `GET companies/:companySlug/overview/new-applications`, validated by
 * StandardSchemaValidationPipe via `@Query({ schema })`. `after` is the id of the last row already
 * shown (the response's `nextCursor`). API-only, so it lives here rather than in @repo/shared, as
 * `auth/dto/oidc-login.dto.ts` does.
 */
export const newApplicationsQuerySchema = z.strictObject({
  after: z.uuid().optional(),
});

export type NewApplicationsQueryDto = z.output<
  typeof newApplicationsQuerySchema
>;
