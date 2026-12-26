import { readOldCompany, writeOldCompany } from '../setup/old-company.ts';
import { expect, signIn, test } from '../support/browser.ts';
import { apply, createCompany, createJob, question } from '../support/data.ts';
import { jobPage } from '../support/pages.ts';

test('a Company with an Application is left for the next release run', { tag: '@setup' }, async () => {
  const company = await createCompany();
  const city = question('short_text', 'City', { required: true });
  const job = await createJob(company, { questions: [city] });
  const { name: applicant } = await apply(job, { name: 'Hana Mostafa', answers: { [city.key]: 'Cairo' } });
  const { email, password } = company.owner;
  writeOldCompany({ owner: { email, password }, company: { name: company.name, slug: company.slug }, job: { slug: job.slug }, applicant });
});

test('an old Company still finds its Application after the upgrade', { tag: '@upgrade' }, async ({ page }) => {
  const { owner, company, job, applicant } = readOldCompany();
  const application = page.getByRole('link', { name: applicant, exact: true });

  await page.goto('/sign-in');
  await signIn(page, owner);

  await expect(page.getByRole('heading', { name: company.name, level: 1 })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'New applications' })).toBeVisible();
  await expect(application).toBeVisible();

  await page.goto(`${jobPage({ company, slug: job.slug })}/candidates?view=board`);
  await expect(page.getByRole('region', { name: 'Applied', exact: true }).getByRole('link', { name: applicant, exact: true })).toBeVisible();
});
