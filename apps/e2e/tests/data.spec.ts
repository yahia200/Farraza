import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, question } from '../support/data.ts';
import { jobPage } from '../support/pages.ts';

test('data made through the API shows in the browser, signed in as one of the Members', { tag: '@setup' }, async ({ newVisitor }) => {
  const acme = await createCompany({ members: ['recruiter'] });
  const city = question('short_text', 'City', { required: true });
  const job = await createJob(acme, { questions: [city] });
  const application = await apply(job, { name: 'Mona Ali', answers: { [city.key]: 'Cairo' } });

  const { page } = await newVisitor(acme.recruiter);
  await page.goto(`${jobPage(job)}/candidates/${application.id}`);
  await expect(page.getByRole('heading', { name: 'Mona Ali' })).toBeVisible();
  await expect(page.getByText('Cairo').filter({ visible: true })).toBeVisible();
});
