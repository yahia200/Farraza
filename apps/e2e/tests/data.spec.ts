import { expect, test } from '../support/browser.ts';
import { apply, createCompany, createJob, createUser, question, type Person } from '../support/data.ts';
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

test('the Owner of a Company has a verified email, and a User made alone only when asked', { tag: '@setup' }, async () => {
  const [{ owner }, user, verified] = await Promise.all([createCompany(), createUser(), createUser('Test User', { verified: true })]);
  const isVerified = async ({ api }: Person) => (await api.ok('GET', '/users/me')).emailVerified;

  expect(await isVerified(owner)).toBe(true);
  expect(await isVerified(user)).toBe(false);
  expect(await isVerified(verified)).toBe(true);
});
