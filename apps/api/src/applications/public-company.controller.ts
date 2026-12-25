import { Controller, Get, Param } from '@nestjs/common';
import { Public } from '@nestjs/authentication';
import { Throttle, minutes } from '@nestjs/throttler';
import { ApplicationsService } from './applications.service.js';

/**
 * The applicant-facing listing of a company's open jobs:
 * GET /api/public/:companySlug, mirroring the web page at /{companySlug}.
 *
 * It sits one segment shallower than the apply controller
 * (public/:companySlug/:jobSlug), so the two routes never overlap — a
 * single-segment /public/acme can't be mistaken for a job slug. Like the apply
 * endpoints it is @Public() (no session). The web app serves it from its shared
 * cache, so the API sees few hits. Only `open` jobs are returned, with a safe
 * public projection.
 *
 * The public page reads (both here and PublicController.get) allow 1,000 requests
 * a minute instead of the global 100: a cached page can't say who is visiting, so
 * the web app's reads all count as one visitor, and one script trying made-up
 * addresses could use up the limit for everyone.
 */
@Public()
@Controller('public/:companySlug')
export class PublicCompanyController {
  constructor(private readonly applications: ApplicationsService) {}

  @Throttle({ default: { limit: 1000, ttl: minutes(1) } })
  @Get()
  list(@Param('companySlug') companySlug: string) {
    return this.applications.listCompanyJobs(companySlug);
  }

  /**
   * Just the company's branding, for the public layout to theme every page
   * under /{companySlug} with one cheap call (no jobs, no form).
   *
   * The static `branding` segment collides in shape with the apply route
   * (public/:companySlug/:jobSlug). It wins because this controller is listed
   * before PublicController in ApplicationsModule, so Nest registers
   * `public/:companySlug/branding` ahead of `public/:companySlug/:jobSlug`.
   * The only cost: a job slugged exactly `branding` is unreachable on its
   * public apply URL — acceptable, and slugs auto-suffix on collision anyway.
   */
  @Throttle({ default: { limit: 1000, ttl: minutes(1) } })
  @Get('branding')
  branding(@Param('companySlug') companySlug: string) {
    return this.applications.getCompanyBranding(companySlug);
  }
}
