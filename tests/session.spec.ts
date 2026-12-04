import { test, expect, Page } from '@playwright/test';
import { uniqueEmail, signupAndLogin } from './helpers';

/** Sign in through the UI on an arbitrary page (used for extra contexts). */
async function signInOnPage(page: Page, email: string, password: string) {
  await page.goto('/auth/signin');
  await page.fill('input[id="email"]', email);
  await page.fill('input[id="password"]', password);
  await page.click('button[type="submit"]');
  await expect(page).toHaveURL(/.*dashboard/, { timeout: 30000 });
}

test.describe('Session lifecycle', () => {
  test('a signed-in session survives reloads and further navigation', async ({
    page,
  }) => {
    await signupAndLogin(
      page,
      uniqueEmail('session-persist'),
      'password123',
      'Session Persist User'
    );

    // Hard reload: the JWT must still be honoured by the server.
    await page.reload();
    await expect(page).toHaveURL(/.*dashboard/, { timeout: 15000 });
    // The layout header and the page each render an h1 "Dashboard".
    await expect(
      page.getByRole('heading', { name: 'Dashboard', exact: true }).first()
    ).toBeVisible();

    // Navigate across a few dashboard pages, then hard-reload again.
    await page.goto('/dashboard/transactions');
    await expect(page).toHaveURL(/.*dashboard\/transactions/);
    await page.goto('/dashboard/accounts');
    await expect(page).toHaveURL(/.*dashboard\/accounts/);

    await page.reload();
    await expect(page).toHaveURL(/.*dashboard\/accounts/, { timeout: 15000 });
    await expect(
      page.getByRole('heading', { name: 'Accounts', exact: true }).first()
    ).toBeVisible();
  });

  test('a revoked session is rejected on the next navigation', async ({
    page,
  }) => {
    const email = uniqueEmail('session-revoke');
    await signupAndLogin(page, email, 'password123', 'Session Revoke User');

    // A second browser context signs in as the same user, creating a second
    // device row.
    const secondContext = await page.context().browser()!.newContext();
    const secondPage = await secondContext.newPage();
    await signInOnPage(secondPage, email, 'password123');

    // From the first device, revoke every other session.
    const revokeRes = await page.request.post('/api/auth/sessions/revoke-others');
    expect(revokeRes.ok()).toBeTruthy();
    const { revoked } = await revokeRes.json();
    expect(revoked).toBeGreaterThanOrEqual(1);

    // The revoked device is bounced to the sign-in page on its next request.
    await secondPage.goto('/dashboard');
    await expect(secondPage).toHaveURL(/.*auth\/signin/, { timeout: 15000 });

    // The device that did the revoking is unaffected.
    await page.goto('/dashboard/transactions');
    await expect(page).toHaveURL(/.*dashboard\/transactions/);

    await secondContext.close();
  });

  test('signing out revokes the device row', async ({ page }) => {
    const email = uniqueEmail('session-signout');
    await signupAndLogin(page, email, 'password123', 'Session Signout User');

    const signOutResponse = page.waitForResponse(
      (response) =>
        response.url().includes('/api/auth/signout') &&
        response.request().method() === 'POST',
      { timeout: 30000 }
    );
    await page.getByRole('button', { name: 'Sign out', exact: true }).click();
    expect((await signOutResponse).ok()).toBe(true);
    await expect(page).toHaveURL(/\/$/, { timeout: 30000 });

    await signInOnPage(page, email, 'password123');
    const sessions = await (await page.request.get('/api/auth/sessions')).json();
    expect(sessions.sessions).toHaveLength(1);
  });

  test('the current session is identified by token, not list position', async ({
    page,
    browser,
  }) => {
    const email = uniqueEmail('session-current');
    await signupAndLogin(page, email, 'password123', 'Session Current User');
    const firstSessions = await (await page.request.get('/api/auth/sessions')).json();
    const firstId = firstSessions.sessions[0].id;

    const secondContext = await browser.newContext();
    const secondPage = await secondContext.newPage();
    await signInOnPage(secondPage, email, 'password123');
    const secondSessions = await (
      await secondPage.request.get('/api/auth/sessions')
    ).json();
    const current = secondSessions.sessions.filter(
      (session: { current: boolean }) => session.current
    );
    expect(current).toHaveLength(1);
    expect(current[0].id).not.toBe(firstId);

    await secondContext.close();
  });
});
