import type { Page } from '@playwright/test';
import { makeWaitLonger } from '../support/ageing.ts';
import { expect, signIn, test, type Visitor } from '../support/browser.ts';
import { createCompany, createUser, type Person } from '../support/data.ts';
import { letIn } from '../support/let-in.ts';
import { emailsTo, linkIn, waitForEmail } from '../support/mail.ts';
import { nameCompany, shownSlug, webAddress } from '../support/pages.ts';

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
    const slug = await nameCompany(page, name);
    await page.getByRole('button', { name: 'Create company' }).click();
    await expect(companyPage(page, name)).toBeVisible();
    expect(await slugsOf(user)).toEqual([slug]);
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
    const slug = await nameCompany(page, name);
    await page.getByRole('button', { name: 'Create company' }).click();
    // They are an Owner from here on, which must not take the second step away.
    await expect(page.getByText(`Brand ${name}`)).toBeVisible();
    await page.getByRole('button', { name: 'Skip for now' }).click();
    await expect(companyPage(page, name)).toBeVisible();
    expect((await slugsOf(acme.recruiter)).sort()).toEqual([acme.slug, slug].sort());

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

// On the second API, where the number of Companies is 0. The web app doesn't use it, so these have no page.
test.describe('when the Beta is full', { tag: '@auth' }, () => {
  test('nobody new can create a Company', async () => {
    const user = await createUser('Salma Adel', { verified: true });
    const onFullBeta = user.api.onFullBeta();

    expect(await onFullBeta.ok('GET', '/company-creation')).toEqual({ refusal: 'beta_full', onWaitingList: false });
    const refused = await onFullBeta.call('POST', '/companies', { name: `Riverbank ${user.id.slice(0, 8)}` });
    expect(refused).toMatchObject({ status: 409, body: { errorCode: 'beta_full' } });
    expect(await slugsOf(user)).toEqual([]);
    // The number is what stops them: the main API has places left.
    expect(await refusalFor(user)).toBeNull();
  });

  test('joining a Company still works', async () => {
    const [acme, user] = await Promise.all([createCompany(), createUser('Omar Said')]);

    await acme.owner.api.onFullBeta().ok('POST', `${acme.path}/members`, { email: user.email, role: 'recruiter' });

    const onFullBeta = user.api.onFullBeta();
    expect(await onFullBeta.ok('GET', '/companies')).toMatchObject([{ slug: acme.slug, role: 'recruiter' }]);
    await onFullBeta.ok('GET', `${acme.path}/jobs`);
  });

  test('a User joins the Waiting list, finds themselves on it later, and joining again changes nothing', async () => {
    const [user, other] = await Promise.all([createUser('Salma Adel', { verified: true }), createUser('Omar Said', { verified: true })]);
    const onFullBeta = user.api.onFullBeta();

    const first = await onFullBeta.call('POST', '/waiting-list');
    expect(first).toEqual({ status: 200, body: { joinedAt: expect.any(String) } });
    expect(await onFullBeta.ok('GET', '/company-creation')).toEqual({ refusal: 'beta_full', onWaitingList: true });
    // As after a lost reply: the same answer, with the date of the first time.
    expect(await onFullBeta.call('POST', '/waiting-list')).toEqual(first);
    expect(await other.api.onFullBeta().ok('GET', '/company-creation')).toEqual({ refusal: 'beta_full', onWaitingList: false });

    // Waiting reserves nothing.
    const refused = await onFullBeta.call('POST', '/companies', { name: `Riverbank ${user.id.slice(0, 8)}` });
    expect(refused).toMatchObject({ status: 409, body: { errorCode: 'beta_full' } });
  });

  test('a User on the Waiting list can still be added to a Company', async () => {
    const [acme, user] = await Promise.all([createCompany(), createUser('Omar Said', { verified: true })]);
    const onFullBeta = user.api.onFullBeta();
    await onFullBeta.ok('POST', '/waiting-list');

    await acme.owner.api.onFullBeta().ok('POST', `${acme.path}/members`, { email: user.email, role: 'recruiter' });

    expect(await onFullBeta.ok('GET', '/companies')).toMatchObject([{ slug: acme.slug, role: 'recruiter' }]);
    expect(await onFullBeta.ok('GET', '/company-creation')).toEqual({ refusal: 'beta_full', onWaitingList: true });
  });

  test('the Waiting list refuses an unverified email and an Owner, and everyone while there are places', async () => {
    const [unverified, verified, acme] = await Promise.all([
      createUser('Salma Adel'),
      createUser('Omar Said', { verified: true }),
      createCompany(),
    ]);
    const join = (api: Person['api']) => api.call('POST', '/waiting-list');

    expect(await join(unverified.api.onFullBeta())).toMatchObject({ status: 403, body: { errorCode: 'email_not_verified' } });
    expect(await join(acme.owner.api.onFullBeta())).toMatchObject({ status: 409, body: { errorCode: 'already_owner' } });
    // The main API has places left.
    expect(await join(verified.api)).toMatchObject({ status: 409, body: { errorCode: 'beta_has_places' } });
    for (const { api } of [unverified, acme.owner, verified]) {
      expect((await api.ok('GET', '/company-creation')).onWaitingList).toBe(false);
    }
  });

  // The only test that runs the command, because the list is one for all of them. Two copies of it at
  // once would let in each other's people: repeat it with `--repeat-each=10 --workers=1`.
  test('people are let in from the Waiting list by how long they wait, each with an email and a place', async ({ page }) => {
    const [first, second, acme] = await Promise.all([
      createUser('Salma Adel', { verified: true }),
      createUser('Omar Said', { verified: true }),
      createCompany(),
    ]);
    // The second one joins before the first, whose date is then moved further back.
    for (const [person, days] of [[second, 1000], [first, 2000]] as const) {
      await person.api.onFullBeta().ok('POST', '/waiting-list');
      makeWaitLonger(person, { days });
    }
    // Being a Member meanwhile must not lead the link of the email anywhere else.
    await acme.owner.api.ok('POST', `${acme.path}/members`, { email: first.email, role: 'recruiter' });
    const SUBJECT = 'Your place in Farraza is ready';
    const create = ({ id, api }: Person) => api.onFullBeta().call('POST', '/companies', { name: `Riverbank ${id.slice(0, 8)}` });

    const misspelled = await letIn('--dryrun', '1');
    expect(misspelled).toMatchObject({ code: 1, output: expect.stringContaining('Say how many people') });
    const dryRun = await letIn('--dry-run', '2');
    expect(dryRun.code, dryRun.output).toBe(0);
    expect(dryRun.output.indexOf(first.email)).toBeGreaterThan(-1);
    expect(dryRun.output.indexOf(second.email)).toBeGreaterThan(dryRun.output.indexOf(first.email));
    expect(await create(first)).toMatchObject({ status: 409, body: { errorCode: 'beta_full' } });

    const run = await letIn('1');
    expect(run.code, run.output).toBe(0);
    const email = await waitForEmail(first.email, SUBJECT);
    expect(await emailsTo(first.email, SUBJECT)).toHaveLength(1);
    expect(await emailsTo(second.email, SUBJECT)).toEqual([]);

    // Signed out, and by way of the sign-in page. The web app uses the main API, which has places.
    await page.goto(linkIn(email));
    await signIn(page, first);
    await expect(page).toHaveURL('/companies/new');
    await expect(companyName(page)).toBeVisible();
    // Signed in, it opens at once.
    await page.goto(linkIn(email));
    await expect(page).toHaveURL('/companies/new');
    await expect(companyName(page)).toBeVisible();

    expect(await create(first)).toMatchObject({ status: 201 });
    expect(await create(first)).toMatchObject({ status: 409, body: { errorCode: 'already_owner' } });
    expect(await create(second)).toMatchObject({ status: 409, body: { errorCode: 'beta_full' } });

    const nextRun = await letIn('1');
    expect(nextRun.code, nextRun.output).toBe(0);
    await waitForEmail(second.email, SUBJECT);
    expect(await create(second)).toMatchObject({ status: 201 });
    expect(await emailsTo(first.email, SUBJECT)).toHaveLength(1);
  });
});

test.describe('the web address of a new Company', { tag: '@auth' }, () => {
  type NewVisitor = (signedInAs: Person) => Promise<Visitor>;

  /** The screens that create a Company, each with someone who may, on the name step. */
  const SCREENS = {
    onboarding: async (newVisitor: NewVisitor) => {
      const user = await createUser('Salma Adel', { verified: true });
      const visitor = await newVisitor(user);
      await visitor.page.goto('/onboarding');
      await visitor.page.getByRole('radio', { name: "I'm setting up my company" }).click();
      return { user, ...visitor, created: (name: string) => companyPage(visitor.page, name) };
    },
    '"Add company"': async (newVisitor: NewVisitor) => {
      const user = await createUser('Salma Adel', { verified: true });
      const visitor = await newVisitor(user);
      await visitor.page.goto('/companies/new');
      return { user, ...visitor, created: (name: string) => visitor.page.getByText(`Brand ${name}`) };
    },
  };

  for (const [screen, open] of Object.entries(SCREENS)) {
    test(`on ${screen}: asked for once, and a way back keeps the name`, async ({ newVisitor, faults }) => {
      const { user, page, address, created } = await open(newVisitor);
      const typo = `Rivrbank ${user.id.slice(0, 8)}`;
      const name = `Riverbank ${user.id.slice(0, 8)}`;
      const asked = await faults.watch({ visitor: address, path: /^\/company-creation\/address$/ });

      await companyName(page).pressSequentially(typo);
      await page.keyboard.press('Enter');
      expect(await shownSlug(page)).toBe(typo.toLowerCase().replace(' ', '-'));
      // Read out by a screen reader, and a second Enter creates nothing.
      await expect(webAddress(page)).toBeFocused();
      await page.keyboard.press('Enter');
      expect(await asked.settled()).toEqual(['GET /company-creation/address']);
      expect(await slugsOf(user)).toEqual([]);

      await page.getByRole('button', { name: 'Back', exact: true }).click();
      await expect(companyName(page)).toHaveValue(typo);
      await expect(companyName(page)).toBeFocused();
      const slug = await nameCompany(page, name);
      expect(slug).toBe(name.toLowerCase().replace(' ', '-'));
      await page.getByRole('button', { name: 'Create company' }).click();
      await expect(created(name)).toBeVisible();
      expect(await slugsOf(user)).toEqual([slug]);
    });

    test(`on ${screen}: a new one to confirm when someone else took it`, async ({ newVisitor }) => {
      const { user, page, created } = await open(newVisitor);
      const other = await createUser('Omar Said', { verified: true });
      const name = `Riverbank ${user.id.slice(0, 8)}`;
      const first = await nameCompany(page, name);
      await other.api.ok('POST', '/companies', { name, slug: first });

      await page.getByRole('button', { name: 'Create company' }).click();
      await expect(alert(page, 'Someone just took that web address.')).toBeVisible();
      const second = await shownSlug(page);
      expect(second).toMatch(new RegExp(`^${first}-[0-9a-f]{4}$`));
      await expect(webAddress(page)).toBeFocused();
      expect(await slugsOf(user)).toEqual([]);

      await page.getByRole('button', { name: 'Create company' }).click();
      await expect(created(name)).toBeVisible();
      expect(await slugsOf(user)).toEqual([second]);
    });
  }

  test('has an ending when the name is taken or belongs to a page of the app', async () => {
    const [acme, user] = await Promise.all([createCompany(), createUser('Salma Adel', { verified: true })]);
    const addressFor = async (name: string) => (await user.api.ok('GET', `/company-creation/address?${new URLSearchParams({ name })}`)).slug;

    expect(await addressFor(acme.name)).toMatch(new RegExp(`^${acme.slug}-[0-9a-f]{4}$`));
    expect(await addressFor('Dashboard')).toMatch(/^dashboard-[0-9a-f]{4}$/);

    const taken = await user.api.call('POST', '/companies', { name: acme.name, slug: acme.slug });
    expect(taken).toMatchObject({ status: 409, body: { errorCode: 'address_taken' } });
    const reserved = await user.api.call('POST', '/companies', { name: 'Dashboard', slug: 'dashboard' });
    expect(reserved).toMatchObject({ status: 400, body: { errors: [{ path: 'slug' }] } });
    expect(await slugsOf(user)).toEqual([]);
  });
});
