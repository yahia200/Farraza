/** What the browser fixture (support/browser.ts) promises every other test. */
import { LOGO_URL } from '../setup/settings.ts';
import { createCompany } from '../support/data.ts';
import { LOGO } from '../support/logo.ts';
import { expect, newUser, signUp, test } from '../support/browser.ts';

test.describe('visitors in a test', { tag: '@setup' }, () => {
  test('each has a rate limit of their own', async ({ page, newVisitor }) => {
    const taken = newUser();
    await signUp(page, taken);
    await expect(page.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();

    const second = (await newVisitor()).page;
    const third = (await newVisitor()).page;
    const message = second.getByRole('alert').filter({ hasText: /\S/ });
    for (let attempt = 1; attempt <= 5; attempt++) {
      await signUp(second, taken);
      await expect(message).toHaveText('An account with this email already exists. Try signing in instead.');
    }
    await signUp(second, taken);
    await expect(message).toHaveText('Too many attempts. Wait a minute and try again.');

    await signUp(third, newUser());
    await expect(third.getByRole('heading', { name: 'Welcome, Salma!' })).toBeVisible();
  });

  test('each sees an uploaded logo on the public page', async ({ page, newVisitor }) => {
    const { slug, name, owner } = await createCompany();
    const settings = (await newVisitor(owner)).page;
    await settings.goto(`/dashboard/${slug}/settings`);
    const choosing = settings.waitForEvent('filechooser');
    await settings.getByRole('button', { name: 'Upload image' }).click();
    await (await choosing).setFiles(LOGO);
    await settings.getByRole('button', { name: 'Save changes' }).click();
    await expect(settings.getByText('Settings saved')).toBeVisible();

    for (const visitor of [page, settings]) {
      await visitor.goto(`/${slug}`);
      await expect(visitor.getByRole('heading', { name })).toBeVisible();
      // The logo has no name of its own (`alt=""`), and it is only drawn once its image has loaded.
      await expect(visitor.locator(`img[src^="${LOGO_URL}/"]`).filter({ visible: true })).toHaveCount(1);
    }
  });
});
