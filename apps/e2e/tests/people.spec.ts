/** What the browser fixture (support/people.ts) promises every other test. */
import { randomUUID } from 'node:crypto';
import { LOGO_URL } from '../setup/settings.ts';
import { LOGO } from '../support/logo.ts';
import { expect, newUser, signUp, test } from '../support/people.ts';

test.describe('people in a test', { tag: '@setup' }, () => {
  test('each has a rate limit of their own', async ({ page, newPerson }) => {
    const taken = newUser();
    await signUp(page, taken);
    await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();

    const second = (await newPerson()).page;
    const third = (await newPerson()).page;
    const tooMany = 'Too many attempts. Wait a minute and try again.';
    for (let attempt = 1; attempt <= 5; attempt++) {
      await signUp(second, taken);
      await expect(second.getByRole('textbox', { name: 'Email' })).toHaveAttribute('aria-invalid', 'true');
      await expect(second.getByText(tooMany)).toBeHidden();
    }
    await signUp(second, taken);
    await expect(second.getByText(tooMany)).toBeVisible();

    await signUp(third, newUser());
    await expect(third.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
  });

  test('each sees an uploaded logo on the public page', async ({ page, newPerson }) => {
    const company = `Riverbank ${randomUUID().slice(0, 8)}`;
    await signUp(page, newUser());
    await page.getByRole('radio', { name: "I'm setting up my company" }).click();
    await page.getByRole('textbox', { name: 'Company name' }).fill(company);
    await page.getByRole('button', { name: 'Create company' }).click();
    await expect(page.getByRole('heading', { name: company, level: 1 })).toBeVisible();
    const [, slug] = /\/dashboard\/([^/]+)/.exec(page.url())!;

    await page.goto(`/dashboard/${slug}/settings`);
    const choosing = page.waitForEvent('filechooser');
    await page.getByRole('button', { name: 'Upload image' }).click();
    await (await choosing).setFiles(LOGO);
    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByText('Settings saved')).toBeVisible();

    for (const visitor of [page, (await newPerson()).page]) {
      await visitor.goto(`/${slug}`);
      await expect(visitor.getByRole('heading', { name: company })).toBeVisible();
      // The logo has no name of its own (`alt=""`), and it is only drawn once its image has loaded.
      await expect(visitor.locator(`img[src^="${LOGO_URL}/"]`).filter({ visible: true })).toHaveCount(1);
    }
  });
});
