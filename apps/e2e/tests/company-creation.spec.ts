import type { Page } from '@playwright/test';
import { expect, test } from '../support/browser.ts';
import { createCompany, createUser, type Person } from '../support/data.ts';
import { linkIn, waitForEmail } from '../support/mail.ts';

const ONE_COMPANY = 'Each account can own one company during the beta.';

const companyPage = (page: Page, name: string) => page.getByRole('heading', { name, level: 1 });
const companyName = (page: Page) => page.getByRole('textbox', { name: 'Company name' });
/** The alert with this text: Next.js keeps an empty alert of its own on every page. */
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });
const slugsOf = async ({ api }: Person) => (await api.ok('GET', '/companies')).map(({ slug }: { slug: string }) => slug);
/** The answer that the two screens ask for before they show a form. */
const refusalFor = async ({ api }: Person) => (await api.ok('GET', '/company-creation')).refusal;

/** Asks for a new link on this page, opens it, and goes on from there. Sign-up sent the first one. */
async function verifyWithNewLink(page: Page, { email }: Person): Promise<void> {
  await page.getByRole('button', { name: 'Send a new link' }).click();
  await expect(page.getByText('Sent. Check your inbox')).toBeVisible();
  await page.goto(linkIn(await waitForEmail(email, 'Confirm your email address', 2)));
  await expect(page.getByText(`${email} is verified. Thanks!`)).toBeVisible();
  await page.getByRole('link', { name: 'Continue to your dashboard' }).click();
}

/** Opens the menu of the Company on screen, and returns its last item. */
async function openSwitcher(page: Page, company: string, role: string) {
  await page.getByRole('button', { name: `${company} ${role}` }).click();
  return page.getByRole('menuitem', { name: 'Add company' });
}

test.describe('who may create a Company', { tag: '@auth' }, () => {
  test('nobody with an unverified email, until they open the link', async ({ newVisitor }) => {
    const user = await createUser('Salma Adel');
    const name = `Riverbank ${user.id.slice(0, 8)}`;
    const refused = await user.api.call('POST', '/companies', { name });
    expect(refused).toMatchObject({ status: 403, body: { errorCode: 'email_not_verified' } });
    expect(await refusalFor(user)).toBe('email_not_verified');
    expect(await slugsOf(user)).toEqual([]);

    const { page } = await newVisitor(user);
    await page.goto('/onboarding');
    await page.getByRole('radio', { name: "I'm setting up my company" }).click();
    await expect(alert(page, 'Verify your email first')).toContainText(user.email);
    await expect(companyName(page)).toHaveCount(0);
    // Joining a team asks for none of this.
    await page.getByRole('radio', { name: "I'm joining my team" }).click();
    await expect(page.getByRole('textbox', { name: 'Ask an admin at your company to add you with this email' })).toHaveValue(user.email);
    await page.getByRole('radio', { name: "I'm setting up my company" }).click();

    await verifyWithNewLink(page, user);
    await page.getByRole('radio', { name: "I'm setting up my company" }).click();
    await companyName(page).fill(name);
    await page.getByRole('button', { name: 'Create company' }).click();
    await expect(companyPage(page, name)).toBeVisible();
  });

  test('a Member who owns none, once their email is verified, and then no other', async ({ newVisitor }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const { page } = await newVisitor(acme.recruiter);
    const name = `Riverbank ${acme.recruiter.id.slice(0, 8)}`;
    await page.goto(`/dashboard/${acme.slug}`);
    await expect(companyPage(page, acme.name)).toBeVisible();
    await (await openSwitcher(page, acme.name, 'recruiter')).click();

    await expect(alert(page, 'Verify your email first')).toBeVisible();
    await expect(companyName(page)).toHaveCount(0);
    // The reminder above every other page would say the same thing again.
    await expect(page.getByRole('button', { name: 'Send a new link' })).toHaveCount(1);
    await verifyWithNewLink(page, acme.recruiter);
    await expect(companyPage(page, acme.name)).toBeVisible();

    await (await openSwitcher(page, acme.name, 'recruiter')).click();
    await companyName(page).fill(name);
    await page.getByRole('button', { name: 'Continue' }).click();
    // They are an Owner from here on, which must not take the second step away.
    await expect(page.getByText(`Brand ${name}`)).toBeVisible();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(companyPage(page, name)).toBeVisible();
    expect(await slugsOf(acme.recruiter)).toHaveLength(2);

    await expect(await openSwitcher(page, name, 'owner')).toBeDisabled();
  });

  test('an Owner not again, but they can still join another Company', async ({ newVisitor }) => {
    const [acme, other] = await Promise.all([createCompany(), createCompany()]);
    const { owner } = acme;
    const refused = await owner.api.call('POST', '/companies', { name: 'Second Company' });
    expect(refused).toMatchObject({ status: 409, body: { errorCode: 'already_owner' } });
    expect(await refusalFor(owner)).toBe('already_owner');
    expect(await slugsOf(owner)).toEqual([acme.slug]);

    await other.owner.api.ok('POST', `${other.path}/members`, { email: owner.email, role: 'recruiter' });
    expect((await slugsOf(owner)).sort()).toEqual([acme.slug, other.slug].sort());

    const { page } = await newVisitor(owner);
    // From the other Company too: what counts is what they own, not where they are.
    for (const [company, role] of [[acme, 'owner'], [other, 'recruiter']] as const) {
      await page.goto(`/dashboard/${company.slug}`);
      await expect(companyPage(page, company.name)).toBeVisible();
      const addCompany = await openSwitcher(page, company.name, role);
      await expect(addCompany).toBeDisabled();
      await expect(addCompany).toHaveAccessibleDescription(ONE_COMPANY);
    }

    await page.goto('/companies/new');
    await expect(alert(page, ONE_COMPANY)).toBeVisible();
    await expect(companyName(page)).toHaveCount(0);
    await page.getByRole('link', { name: 'Back to your dashboard' }).click();
    await expect(page).toHaveURL(/\/dashboard\/[^/]+$/);
  });

  test('only the page that creates a Company asks the API whether they may', async ({ newVisitor, faults }) => {
    const acme = await createCompany({ members: ['recruiter'] });
    const { page, address } = await newVisitor(acme.recruiter);
    const asked = await faults.watch({ visitor: address, path: /^\/company-creation$/ });

    await page.goto(`/dashboard/${acme.slug}`);
    await expect(companyPage(page, acme.name)).toBeVisible();
    const addCompany = await openSwitcher(page, acme.name, 'recruiter');
    await expect(addCompany).toBeVisible();
    expect(await asked.settled(), 'the dashboard with its menu open').toEqual([]);

    await addCompany.click();
    await expect(alert(page, 'Verify your email first')).toBeVisible();
    expect(await asked.settled(), '"Add company"').toEqual(['GET /company-creation']);
  });
});
