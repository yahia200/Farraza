import { expect, test } from '@playwright/test';
import { apply, createCompany, createJob, question } from '../support/data.ts';
import { browserVisitorHeaders } from '../support/visitor.ts';

test('data made through the API shows in the browser, signed in as one of the Members', { tag: '@setup' }, async ({ browser }) => {
  const acme = await createCompany({ members: ['recruiter'] });
  const city = question('short_text', 'City', { required: true });
  const job = await createJob(acme, { questions: [city] });
  const application = await apply(job, { name: 'Mona Ali', answers: { [city.key]: 'Cairo' } });

  const context = await browser.newContext({ extraHTTPHeaders: browserVisitorHeaders(acme.recruiter.api.address) });
  await context.addCookies(acme.recruiter.api.browserCookies());
  const page = await context.newPage();
  await page.goto(`/dashboard/${acme.slug}/jobs/${job.slug}/candidates/${application.id}`);
  await expect(page.getByRole('heading', { name: 'Mona Ali' })).toBeVisible();
  await expect(page.getByText('Cairo').filter({ visible: true })).toBeVisible();
  await context.close();
});
