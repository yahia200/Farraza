/**
 * The browser fixture: import `test` and `expect` from here, not from Playwright. `page` is the first
 * visitor in a test and is signed out. `newVisitor()` opens another one, and `newVisitor(company.owner)`
 * one who is signed in as a person made by data.ts. Each has an address and cookies of their own, and
 * sees uploaded logos. `faults` breaks or lists their calls to the API (faults.ts).
 */
import { randomUUID } from 'node:crypto';
import { type BrowserContext, type Page, test as base } from '@playwright/test';
import { LOGO_URL, STORAGE } from '../setup/settings.ts';
import type { ApiClient } from './api.ts';
import { Faults } from './faults.ts';
import { browserVisitorHeaders, newVisitorAddress } from './visitor.ts';

export { expect } from '@playwright/test';

export interface Visitor {
  page: Page;
  context: BrowserContext;
  /** What the API counts this visitor's calls by. */
  address: string;
}

export interface NewUser {
  name: string;
  email: string;
  password: string;
}

/**
 * Nothing answers at the logo address (`LOGO_URL`), so the image comes from the E2E public bucket.
 * `route.continue` can't do this: it must keep the protocol (https://playwright.dev/docs/api/class-route).
 */
async function answerLogos(context: BrowserContext): Promise<void> {
  await context.route(`${LOGO_URL}/**`, async (route) => {
    const { pathname } = new URL(route.request().url());
    const stored = await fetch(`${STORAGE.endpoint}/${STORAGE.publicBucket}${pathname}`);
    await route.fulfill({
      status: stored.status,
      contentType: stored.headers.get('content-type') ?? undefined,
      body: Buffer.from(await stored.arrayBuffer()),
    });
  });
}

interface Fixtures {
  visitorAddress: string;
  newVisitor: (signedInAs?: { api: ApiClient }) => Promise<Visitor>;
  faults: Faults;
}

export const test = base.extend<Fixtures>({
  /** The address of the first visitor, the one behind `page`. */
  // Playwright reads the first argument's pattern, so it can't be left out.
  // oxlint-disable-next-line no-empty-pattern
  visitorAddress: async ({}, use) => use(newVisitorAddress()),

  extraHTTPHeaders: async ({ visitorAddress }, use) => use(browserVisitorHeaders(visitorAddress)),

  context: async ({ context }, use) => {
    await answerLogos(context);
    await use(context);
  },

  newVisitor: async ({ browser }, use) => {
    const opened: BrowserContext[] = [];
    await use(async (signedInAs) => {
      const address = signedInAs?.api.address ?? newVisitorAddress();
      // The rest (baseURL, viewport) comes from the config: Playwright applies `use` to every new context.
      const context = await browser.newContext({ extraHTTPHeaders: browserVisitorHeaders(address) });
      opened.push(context);
      await answerLogos(context);
      if (signedInAs) await context.addCookies(signedInAs.api.browserCookies());
      return { page: await context.newPage(), context, address };
    });
    for (const context of opened) await context.close();
  },

  // Same as above: the pattern can't be left out.
  // oxlint-disable-next-line no-empty-pattern
  faults: async ({}, use) => {
    const faults = new Faults();
    await use(faults);
    await faults.removeAll();
  },
});

/** Nobody else has this email address, so every test can sign up. */
export function newUser(name = 'Salma Adel'): NewUser {
  return { name, email: `user-${randomUUID()}@example.com`, password: `pass-${randomUUID()}` };
}

/** Fills in the sign-up page and sends it. The caller checks what comes next. */
export async function signUp(page: Page, user: NewUser): Promise<void> {
  await page.goto('/sign-up');
  await page.getByRole('textbox', { name: 'Name' }).fill(user.name);
  await page.getByRole('textbox', { name: 'Email' }).fill(user.email);
  await page.getByRole('textbox', { name: 'Password' }).fill(user.password);
  await page.getByRole('button', { name: 'Create account' }).click();
}

/** Fills in the sign-in page, which must be open, and sends it. The caller checks what comes next. */
export async function signIn(page: Page, { email, password }: Pick<NewUser, 'email' | 'password'>): Promise<void> {
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('textbox', { name: 'Password' }).fill(password);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
}
