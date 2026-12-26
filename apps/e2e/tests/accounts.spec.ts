import { randomUUID } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import { makeEmailLinkOlder } from '../support/ageing.ts';
import { createCompany, createJob, createUser, type Company, type Person } from '../support/data.ts';
import { emailsTo, linkIn, waitForEmail } from '../support/mail.ts';
import { jobPage } from '../support/pages.ts';
import { expect, newUser, signIn, signUp, test } from '../support/browser.ts';

const RESET = 'Reset your password';
const CONFIRM = 'Confirm your email address';

const signInPage = (page: Page) => page.getByRole('heading', { name: 'Welcome back' });
const companyPage = (page: Page, { name }: Company) => page.getByRole('heading', { name, level: 1 });
/** The alert with this text: Next.js keeps an empty alert of its own on every page. */
const alert = (page: Page, text: string) => page.getByRole('alert').filter({ hasText: text });

async function signOut(page: Page, { name, email }: Person): Promise<void> {
  await page.getByRole('button', { name: `${name} ${email}` }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
}

/** Call it once something that is there has loaded, or it passes on an empty page. */
async function expectNotOnScreen(part: Page | Locator, texts: string[]): Promise<void> {
  for (const text of texts) await expect(part.getByText(text).filter({ visible: true })).toHaveCount(0);
}

/** Asks for a reset link on the page and returns the one from the email. */
async function askForResetLink(page: Page, email: string): Promise<string> {
  await page.goto('/forgot-password');
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Send me a link' }).click();
  await expect(page.getByText('Check your email')).toBeVisible();
  return linkIn(await waitForEmail(email, RESET));
}

async function chooseNewPassword(page: Page, link: string, password: string): Promise<void> {
  await page.goto(link);
  await page.getByRole('textbox', { name: 'New password' }).fill(password);
  await page.getByRole('button', { name: 'Set password and sign in' }).click();
}

test.describe('accounts', { tag: '@auth' }, () => {
  test('a User signs in with the right password only, and Back shows nothing after signing out', async ({ page }) => {
    const acme = await createCompany();
    await page.goto('/sign-in');
    await signIn(page, { email: acme.owner.email, password: 'not-the-password' });
    await expect(alert(page, "That email and password don't match an account.")).toBeVisible();

    await signIn(page, acme.owner);
    await expect(companyPage(page, acme)).toBeVisible();

    await signOut(page, acme.owner);
    await expect(signInPage(page)).toBeVisible();
    await page.goBack();
    // The sign-in page stays on screen until the server has answered for the dashboard, so its heading
    // alone would prove nothing.
    await expect(page).toHaveURL('/sign-in');
    await expect(signInPage(page)).toBeVisible();
    await expectNotOnScreen(page, [acme.name, acme.owner.email]);
  });

  test('a page opened while signed out leads to sign-in', async ({ page }) => {
    const { slug } = await createCompany();
    for (const address of ['/dashboard', `/dashboard/${slug}`, `/dashboard/${slug}/members`, '/dashboard/settings', '/onboarding']) {
      await page.goto(address);
      await expect(signInPage(page), address).toBeVisible();
    }
  });

  test('a session that ended elsewhere leads to sign-in at the next click', async ({ newVisitor }) => {
    const acme = await createCompany();
    const job = await createJob(acme);
    const { page, context } = await newVisitor(acme.owner);
    const editing = await context.newPage();
    await page.goto(`/dashboard/${acme.slug}`);
    await expect(companyPage(page, acme)).toBeVisible();
    await editing.goto(jobPage(job));
    await editing.getByRole('textbox', { name: 'Job title' }).fill('Never saved');

    await acme.owner.api.ok('POST', '/auth/sign-out');

    await page.getByRole('link', { name: 'Members' }).click();
    await expect(signInPage(page)).toBeVisible();
    await editing.getByRole('button', { name: 'Save changes' }).click();
    await expect(signInPage(editing)).toBeVisible();
  });

  test('a password reset link works once and ends every other session', async ({ page, newVisitor }) => {
    const acme = await createCompany();
    const { owner } = acme;
    const elsewhere = (await newVisitor(owner)).page;
    await elsewhere.goto(`/dashboard/${acme.slug}`);
    await expect(companyPage(elsewhere, acme)).toBeVisible();
    const password = `new-${randomUUID()}`;

    const link = await askForResetLink(page, owner.email);
    await chooseNewPassword(page, link, password);
    await expect(companyPage(page, acme)).toBeVisible();

    await elsewhere.getByRole('link', { name: 'Members' }).click();
    await expect(signInPage(elsewhere)).toBeVisible();

    await chooseNewPassword(page, link, `again-${randomUUID()}`);
    await expect(alert(page, 'This reset link is invalid or has expired.')).toBeVisible();

    await signIn(elsewhere, owner);
    await expect(alert(elsewhere, "That email and password don't match an account.")).toBeVisible();
    await signIn(elsewhere, { email: owner.email, password });
    await expect(companyPage(elsewhere, acme)).toBeVisible();
  });

  test('a password reset link is refused after an hour', async ({ page }) => {
    const { email, password } = await createUser();
    const link = await askForResetLink(page, email);
    makeEmailLinkOlder(link, { hours: 1 });

    await chooseNewPassword(page, link, `new-${randomUUID()}`);
    const refusal = alert(page, 'This reset link is invalid or has expired.');
    await expect(refusal.getByRole('link', { name: 'Ask for a new link' })).toBeVisible();

    await page.goto('/sign-in');
    await signIn(page, { email, password });
    await expect(page.getByRole('heading', { name: 'Welcome, Test!' })).toBeVisible();
  });

  test('"Forgot your password?" answers the same for a known and an unknown email', async ({ page }) => {
    const { email: known } = await createUser();
    const unknown = `nobody-${randomUUID()}@example.test`;

    const answers: string[] = [];
    for (const email of [unknown, known]) {
      await page.goto('/forgot-password');
      await page.getByRole('textbox', { name: 'Email' }).fill(email);
      await page.getByRole('button', { name: 'Send me a link' }).click();
      const answer = alert(page, 'Check your email');
      await expect(answer).toContainText(`If ${email} belongs to an account, we've sent it a link`);
      answers.push((await answer.innerText()).replace(email, 'EMAIL'));
    }
    expect(answers[0]).toBe(answers[1]);

    // Asked for last, so by now the other one would be there too.
    await waitForEmail(known, RESET);
    expect(await emailsTo(unknown, RESET)).toEqual([]);
  });

  test('a verification link works once', async ({ page }) => {
    const user = newUser();
    await signUp(page, user);
    const link = linkIn(await waitForEmail(user.email, CONFIRM));

    await page.goto(link);
    await expect(page.getByText(`${user.email} is verified. Thanks!`)).toBeVisible();

    await page.goto(link);
    await expect(alert(page, "We couldn't confirm your address")).toContainText('This link is invalid or has expired.');
  });

  test('a verification link is refused after 24 hours, and "Send a new link" sends one that works', async ({ page }) => {
    const user = newUser();
    await signUp(page, user);
    const link = linkIn(await waitForEmail(user.email, CONFIRM));
    makeEmailLinkOlder(link, { hours: 24 });

    await page.goto(link);
    await expect(alert(page, "We couldn't confirm your address")).toContainText('This link is invalid or has expired.');
    await page.getByRole('button', { name: 'Send a new link' }).click();
    await expect(page.getByText('Sent. Check your inbox')).toBeVisible();

    const newLink = linkIn(await waitForEmail(user.email, CONFIRM, 2));
    expect(newLink).not.toBe(link);
    await page.goto(newLink);
    await expect(page.getByText(`${user.email} is verified. Thanks!`)).toBeVisible();
  });

  test('switching Company shows the other Company, and the role there', async ({ newVisitor }) => {
    const [own, other] = [await createCompany(), await createCompany()];
    const [ownJob, otherJob] = [await createJob(own), await createJob(other)];
    await other.owner.api.ok('POST', `${other.path}/members`, { email: own.owner.email, role: 'interviewer' });
    const { page } = await newVisitor(own.owner);
    const newJob = page.getByRole('button', { name: 'New job' });
    // The sidebar and the page. Outside it, Next.js announces a new page to screen readers, and it takes
    // the heading of the previous one when the new title isn't there yet.
    const dashboard = page.locator('[data-slot=sidebar-wrapper]');

    await page.goto(`/dashboard/${own.slug}`);
    await expect(companyPage(page, own)).toBeVisible();
    await expect(page.getByRole('link', { name: ownJob.title })).toBeVisible();
    await expect(newJob.first()).toBeVisible();

    await page.getByRole('button', { name: `${own.name} owner` }).click();
    await page.getByRole('menuitem', { name: other.name }).click();
    await expect(companyPage(page, other)).toBeVisible();
    await expect(page.getByRole('button', { name: `${other.name} interviewer` })).toBeVisible();
    await expect(page.getByRole('link', { name: otherJob.title })).toBeVisible();
    await expect(newJob).toHaveCount(0);
    await expectNotOnScreen(dashboard, [own.name, ownJob.title]);

    await page.getByRole('link', { name: 'Jobs', exact: true }).click();
    await expect(page.getByRole('link', { name: otherJob.title })).toBeVisible();
    await expectNotOnScreen(dashboard, [own.name, ownJob.title]);
  });

  test('after another User signs in on the same browser, nothing of the first one is left', async ({ page }) => {
    const [first, second] = [await createCompany(), await createCompany()];
    const [firstJob, secondJob] = [await createJob(first), await createJob(second)];
    const traces = [first.name, first.owner.email, firstJob.title];

    /** The same steps for both, so the second User opens every page that the first one had open. */
    const lookAround = async (company: Company, jobTitle: string) => {
      await expect(companyPage(page, company)).toBeVisible();
      await expect(page.getByRole('link', { name: jobTitle })).toBeVisible();
      await expect(page.getByRole('button', { name: `${company.name} owner` })).toBeVisible();
    };
    const openSettings = async ({ name, email }: Person) => {
      await page.getByRole('button', { name: `${name} ${email}` }).click();
      await page.getByRole('menuitem', { name: 'Settings' }).click();
      await page.getByRole('tab', { name: 'Account' }).click();
      await expect(page.getByRole('tabpanel', { name: 'Account' }).getByText(email)).toBeVisible();
    };

    await page.goto('/sign-in');
    await signIn(page, first.owner);
    await lookAround(first, firstJob.title);
    await openSettings(first.owner);
    await signOut(page, first.owner);

    await expect(signInPage(page)).toBeVisible();
    // Typed like a person does. Filled in at once, within about 0.3 s, the browser goes to the first User's
    // Company and shows "404" (.scratch/e2e-tests/issues/08-accounts-and-limits.md, Comments).
    await page.getByRole('textbox', { name: 'Email' }).pressSequentially(second.owner.email, { delay: 20 });
    await signIn(page, second.owner);
    await lookAround(second, secondJob.title);
    await expectNotOnScreen(page, traces);
    await openSettings(second.owner);
    await expectNotOnScreen(page, traces);
  });
});
