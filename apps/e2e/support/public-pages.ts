/**
 * The web server keeps the public pages of a Company for an hour (apps/web/lib/public-jobs.ts). A test
 * that a change shows on them calls `fillCache` before the change: without it, the test also passes for
 * pages that were never kept.
 *
 *   await fillCache(applicant, faults, job);
 *   ... // a Member changes something in the browser
 *   await openBoth(applicant, { ...job, title: 'The new title' });
 */
import { expect, type Page } from '@playwright/test';
import { LOGO_URL } from '../setup/settings.ts';
import type { Company, Job } from './data.ts';
import type { Faults } from './faults.ts';
import { applyPage, shown } from './pages.ts';

/**
 * For `toPass`, when the reply to a change was lost: the web server may then serve the old page for one
 * second more (`refreshAfterCall` in apps/web/lib/public-jobs.ts). The rest is for loading the page.
 */
export const REFRESHED = { timeout: 5_000 };

export const companyPage = ({ slug }: Pick<Company, 'slug'>) => `/${slug}`;

/** The logo has no name of its own (`alt=""`), and it is only drawn once its image has loaded. */
export const logo = (page: Page) => page.locator(`img[src^="${LOGO_URL}/"]`).filter({ visible: true });

/** What the Company's color fills. */
export const coloredFrame = (page: Page) => page.locator('[data-public-layout]').filter({ visible: true });

export const watchPublicReads = (faults: Faults, company: Company) => faults.watch({ company: company.slug, path: /^\/public\// });

/**
 * Opens both pages until the web server has them, and checks that it does: opening them again asks the
 * API for nothing.
 */
export async function fillCache(page: Page, faults: Faults, job: Job): Promise<void> {
  const reads = await watchPublicReads(faults, job.company);
  await openBoth(page, job);
  const { publicPath } = job;
  const company = `/public/${job.company.slug}`;
  expect((await reads.settled()).sort()).toEqual([`GET ${company}`, `GET ${company}/branding`, `GET ${publicPath}`].sort());
  await openBoth(page, job);
  expect(await reads.settled(), 'the second load came from the cache').toHaveLength(3);
}

/** The Company page, then the Job's apply page. Each shows the Job's title. */
export async function openBoth(page: Page, job: Job): Promise<void> {
  await page.goto(companyPage(job.company));
  await expect(page.getByRole('link', { name: job.title })).toBeVisible();
  await page.goto(applyPage(job));
  await expect(shown(page, job.title)).toBeVisible();
}
