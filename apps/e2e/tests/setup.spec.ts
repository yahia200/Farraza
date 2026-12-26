import { API_URL } from '../setup/settings.ts';
import { expect, test } from '../support/browser.ts';

test.describe('the setup', { tag: '@setup' }, () => {
  test('the sign-in page opens in the browser', async ({ page }) => {
    await page.goto('/sign-in');
    await expect(page.getByRole('textbox', { name: 'Email' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();
  });

  test('the API answers its health check', async ({ request }) => {
    const response = await request.get(`${API_URL}/api/health`);
    expect(response.status()).toBe(200);
    expect(await response.text()).toBe('OK');
  });
});
