import { test, expect } from '@playwright/test';
import { signOut, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Email normalization', () => {
  test('normalizes registration, accepts case variants, and rejects duplicates', async ({
    page,
  }) => {
    const email = uniqueEmail('mixed-case').toUpperCase();
    const normalized = email.toLowerCase();

    const registered = await page.request.post('/api/auth/register', {
      data: { name: 'Mixed Case User', email, password: 'password123' },
    });
    expect(registered.ok()).toBeTruthy();
    expect((await registered.json()).user.email).toBe(normalized);

    const duplicate = await page.request.post('/api/auth/register', {
      data: { name: 'Duplicate User', email: normalized, password: 'password123' },
    });
    expect(duplicate.status()).toBe(400);

    await page.goto('/auth/signin');
    await page.getByTestId('signin-email').fill(email);
    await page.getByTestId('signin-password').fill('password123');
    await page.getByTestId('signin-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });

    await signOut(page);
    await page.goto('/auth/signin');
    await page.getByTestId('signin-email').fill(normalized);
    await page.getByTestId('signin-password').fill('password123');
    await page.getByTestId('signin-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  });

  test('normalizes an email changed in profile settings', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('profile-email'), 'password123', 'Profile Email');
    const nextEmail = uniqueEmail('profile-next').toUpperCase();
    const response = await page.request.put('/api/auth/profile', {
      data: { name: 'Profile Email', email: nextEmail },
    });
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).user.email).toBe(nextEmail.toLowerCase());

    await signOut(page);
    await page.goto('/auth/signin');
    await page.getByTestId('signin-email').fill(nextEmail.toLowerCase());
    await page.getByTestId('signin-password').fill('password123');
    await page.getByTestId('signin-submit').click();
    await expect(page).toHaveURL(/\/dashboard$/, { timeout: 30000 });
  });
});
