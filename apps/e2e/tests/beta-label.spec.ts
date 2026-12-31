/** The label of the Beta: users see it, Applicants don't (GLOSSARY.md, "Beta"). */
import type { Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { createCompany, createJob } from '../support/data.ts';
import { applyPage, shown, toast } from '../support/pages.ts';
import { companyPage } from '../support/public-pages.ts';
import { feedbackFrom } from '../support/stored-feedback.ts';

const badge = (page: Page) => shown(page, 'Beta');

test('every Member sees the badge and can send feedback', { tag: '@roles' }, async ({ newVisitor }) => {
  const acme = await createCompany({ members: ['admin', 'recruiter', 'interviewer'] });
  for (const [role, person] of Object.entries({ owner: acme.owner, admin: acme.admin, recruiter: acme.recruiter, interviewer: acme.interviewer })) {
    await test.step(role, async () => {
      const { page } = await newVisitor(person);
      // The query must not be stored with the page: it can hold what someone searched for.
      await page.goto(`/dashboard/${acme.slug}/jobs?from=test`);
      await expect(badge(page)).toBeVisible();

      await page.getByRole('button', { name: 'Send feedback' }).click();
      const dialog = page.getByRole('dialog', { name: 'Send feedback' });
      await dialog.getByRole('textbox', { name: 'Your feedback' }).fill(`From the ${role}`);
      await dialog.getByRole('button', { name: 'Send' }).click();

      await expect(toast(page, 'Feedback sent')).toBeVisible();
      await expect(dialog).toBeHidden();
      expect(feedbackFrom(person)).toEqual([{ message: `From the ${role}`, page: `/dashboard/${acme.slug}/jobs` }]);
    });
  }
});

test("the landing page says it is a beta, and a Company's public pages don't", { tag: '@public-pages' }, async ({ page }) => {
  const job = await createJob(await createCompany());

  // First where the badge is, so that a renamed one doesn't pass as a missing one below.
  await page.goto('/');
  await expect(badge(page)).toBeVisible();
  await expect(page.getByText('Free during the beta')).toBeVisible();

  await page.goto(companyPage(job.company));
  await expect(page.getByRole('link', { name: job.title })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
  await page.goto(applyPage(job));
  await expect(page.getByRole('button', { name: 'Apply now' })).toBeVisible();
  await expect(badge(page)).toHaveCount(0);
});
