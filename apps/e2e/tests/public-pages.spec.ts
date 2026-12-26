/**
 * The web server keeps the public pages of a Company for an hour (apps/web/lib/public-jobs.ts). They must
 * still show a change at once. Changes are made in the browser, because the web app is what refreshes them.
 */
import type { Page } from '@playwright/test';
import { LOGO_URL } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';
import { createCompany, createJob, type Company, type Job } from '../support/data.ts';
import type { Faults } from '../support/faults.ts';
import { LOGO } from '../support/logo.ts';

/** A toast is a dialog named by its title. */
const toast = (page: Page, title: string) => page.getByRole('dialog', { name: title });
/** The apply page has no headings. */
const shown = (page: Page, text: string) => page.getByText(text, { exact: true }).filter({ visible: true });
/** The logo has no name of its own (`alt=""`), and it is only drawn once its image has loaded. */
const logo = (page: Page) => page.locator(`img[src^="${LOGO_URL}/"]`).filter({ visible: true });

const companyPage = ({ slug }: Company) => `/${slug}`;
const applyPage = ({ company, slug }: Job) => `/${company.slug}/${slug}`;
const jobPage = ({ company, slug }: Job) => `/dashboard/${company.slug}/jobs/${slug}`;

const watchPublicReads = (faults: Faults, company: Company) => faults.watch({ company: company.slug, path: /^\/public\// });

/**
 * Opens both pages until the web server has them, and checks that it does: opening them again asks the
 * API for nothing. Without this, "shows at once" would also hold for pages that were never kept.
 */
async function fillCache(page: Page, faults: Faults, job: Job): Promise<void> {
  const reads = await watchPublicReads(faults, job.company);
  await openBoth(page, job);
  const { publicPath } = job;
  const company = `/public/${job.company.slug}`;
  expect((await reads.settled()).sort()).toEqual([`GET ${company}`, `GET ${company}/branding`, `GET ${publicPath}`].sort());
  await openBoth(page, job);
  expect(await reads.settled(), 'the second load came from the cache').toHaveLength(3);
}

async function openBoth(page: Page, job: Job): Promise<void> {
  await page.goto(companyPage(job.company));
  await expect(page.getByRole('link', { name: job.title })).toBeVisible();
  await page.goto(applyPage(job));
  await expect(shown(page, job.title)).toBeVisible();
}

test.describe('public pages', { tag: '@public-pages' }, () => {
  test('closing a Job takes it off both pages, and reopening brings it back', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    await fillCache(applicant, faults, job);

    await page.goto(jobPage(job));
    await page.getByRole('button', { name: 'Close job' }).click();
    await page.getByRole('alertdialog', { name: 'Close this job?' }).getByRole('button', { name: 'Close job' }).click();
    await expect(toast(page, 'Job closed')).toBeVisible();
    await applicant.goto(companyPage(job.company));
    await expect(applicant.getByText('No open positions right now')).toBeVisible();
    await expect(applicant.getByRole('link', { name: job.title })).toHaveCount(0);
    await applicant.goto(applyPage(job));
    await expect(shown(applicant, "This job isn't accepting applications")).toBeVisible();

    await page.getByRole('button', { name: 'Reopen job' }).click();
    await expect(toast(page, 'Job reopened')).toBeVisible();
    await openBoth(applicant, job);
    await expect(applicant.getByRole('button', { name: 'Apply now' })).toBeVisible();
  });

  test('a new Job title shows at once', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    await fillCache(applicant, faults, job);

    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill('Night shift engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Job saved')).toBeVisible();

    await openBoth(applicant, { ...job, title: 'Night shift engineer' });
    await expect(shown(applicant, job.title)).toHaveCount(0);
  });

  test('a new Company name, color and logo show at once', async ({ page: applicant, newVisitor, faults }) => {
    const job = await createJob(await createCompany());
    const { company } = job;
    const { page } = await newVisitor(company.owner);
    const frame = applicant.locator('[data-public-layout]').filter({ visible: true });
    const renamed = `${company.name} Renamed`;
    await fillCache(applicant, faults, job);
    await page.goto(`/dashboard/${company.slug}/settings`);

    // Each is saved alone: one refresh must not hide that another is missing.
    const save = async () => {
      await page.getByRole('button', { name: 'Save changes' }).click();
      await expect(toast(page, 'Settings saved')).toBeVisible();
      // Without the toast of this save, for the next one.
      await page.reload();
    };
    const onBothPages = async (check: () => Promise<void>) => {
      for (const address of [companyPage(company), applyPage(job)]) {
        await applicant.goto(address);
        await test.step(address, check);
      }
    };

    await test.step('name', async () => {
      await page.getByRole('textbox', { name: 'Company name' }).fill(renamed);
      await save();
      await onBothPages(() => expect(shown(applicant, renamed)).toBeVisible());
    });

    await test.step('color', async () => {
      await page.getByRole('button', { name: 'Brand color' }).click();
      await page.getByRole('textbox', { name: 'Hex color' }).fill('#0a7d32');
      await page.keyboard.press('Escape');
      await save();
      await onBothPages(() => expect(frame).toHaveCSS('background-color', 'rgb(10, 125, 50)'));
    });

    await test.step('logo', async () => {
      const choosing = page.waitForEvent('filechooser');
      await page.getByRole('button', { name: 'Upload image' }).click();
      await (await choosing).setFiles(LOGO);
      await save();
      await onBothPages(() => expect(logo(applicant)).toHaveCount(1));
    });
  });

  test('a saved draft stays hidden, and publishing shows it', async ({ page: applicant, newVisitor }) => {
    const job = await createJob(await createCompany());
    const { page } = await newVisitor(job.company.owner);
    const label = 'Which city do you live in?';
    /** Up to the phone number, the last step of a form without questions. */
    const answerContactSteps = async () => {
      await applicant.goto(applyPage(job));
      await applicant.getByRole('button', { name: 'Apply now' }).click();
      await applicant.getByRole('textbox', { name: "What's your full name?" }).fill('Mona Ali');
      await applicant.getByRole('button', { name: 'Next' }).click();
      await applicant.getByRole('textbox', { name: "What's your email address?" }).fill('mona@example.test');
      await applicant.getByRole('button', { name: 'Next' }).click();
      await applicant.getByRole('textbox', { name: "What's your phone number?" }).fill('+201001234567');
    };

    await page.goto(`${jobPage(job)}/form`);
    await page.getByRole('button', { name: 'Add question' }).click();
    await page.getByRole('menuitem', { name: 'Short text' }).click();
    await page.getByRole('textbox', { name: 'Question', exact: true }).fill(label);
    await page.getByRole('button', { name: 'Save draft' }).click();
    await expect(toast(page, 'Draft saved')).toBeVisible();

    // The first visit of all, so this page is no older copy that merely hides the draft.
    await answerContactSteps();
    await expect(applicant.getByRole('button', { name: 'Send application' })).toBeVisible();
    // The page holds the questions of all steps. `includes`, or a failure prints the whole page.
    expect((await applicant.content()).includes(label), 'the draft is in the page').toBe(false);

    await page.getByRole('button', { name: 'Publish', exact: true }).click();
    await page.getByRole('alertdialog', { name: 'Publish this form?' }).getByRole('button', { name: 'Publish' }).click();
    await expect(toast(page, 'Form published')).toBeVisible();
    await answerContactSteps();
    expect((await applicant.content()).includes(label), 'the published form is in the page').toBe(true);
    await applicant.getByRole('button', { name: 'Next' }).click();
    await expect(applicant.getByRole('textbox', { name: label })).toBeVisible();
  });

  test("one Company's sign-in and saves leave another's pages cached", async ({ page: applicant, newVisitor, faults }) => {
    const [company, otherCompany] = await Promise.all([createCompany(), createCompany()]);
    const [job, otherJob] = await Promise.all([createJob(company), createJob(otherCompany)]);
    await fillCache(applicant, faults, job);
    await fillCache(applicant, faults, otherJob);
    const reads = await watchPublicReads(faults, company);
    const otherReads = await watchPublicReads(faults, otherCompany);

    const { page } = await newVisitor();
    await page.goto('/sign-in');
    await page.getByRole('textbox', { name: 'Email' }).fill(company.owner.email);
    await page.getByRole('textbox', { name: 'Password' }).fill(company.owner.password);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await expect(page.getByRole('heading', { name: company.name, level: 1 })).toBeVisible();
    await page.goto(jobPage(job));
    await page.getByRole('textbox', { name: 'Job title' }).fill('Night shift engineer');
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Job saved')).toBeVisible();
    await page.goto(`/dashboard/${company.slug}/settings`);
    await page.getByRole('textbox', { name: 'Company name' }).fill(`${company.name} Renamed`);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(toast(page, 'Settings saved')).toBeVisible();

    // Another visitor, so that no browser can have kept a page.
    const visitor = (await newVisitor()).page;
    await openBoth(visitor, { ...job, title: 'Night shift engineer' });
    expect(await reads.settled(), "the saves refreshed the Company's own pages").toHaveLength(3);
    await openBoth(visitor, otherJob);
    expect(await otherReads.settled()).toEqual([]);
  });
});
