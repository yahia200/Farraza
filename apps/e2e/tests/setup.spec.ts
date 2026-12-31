import { API_URL, FULL_API_URL } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';

test.describe('the setup', { tag: '@setup' }, () => {
  test('the sign-in page opens in the browser', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  for (const [name, url] of [['the API', API_URL], ['the second API', FULL_API_URL]] as const) {
    test(`${name} answers its health check`, async ({ request }) => {
      const response = await request.get(`${url}/api/health`);
      expect(response.status()).toBe(200);
      expect(await response.text()).toBe('OK');
    });
  }
});
