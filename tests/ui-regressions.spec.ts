import { test, expect } from '@playwright/test';
import {
  createAccount,
  createBudget,
  createCategory,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Dashboard and category regressions', () => {
  test('income and expense shortcuts open the correctly typed form', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('shortcut'), 'password123', 'Shortcut User');
    await createAccount(page, 'Shortcut Account', 'CHECKING', 0);

    for (const type of ['income', 'expense'] as const) {
      const label = type === 'income' ? 'Income' : 'Expense';
      await page.goto('/dashboard');
      await page.getByRole('link', { name: `Add ${label}`, exact: true }).click();
      await expect(page.getByTestId('transaction-form')).toBeVisible();
      await expect(page.getByTestId('transaction-type-select')).toContainText(label);
      await page.getByRole('button', { name: 'Cancel', exact: true }).click();
      await expect(page.getByTestId('transaction-form')).toBeHidden();
    }
  });

  test('dashboard totals include every budget, not only visible rows', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('budget-total'), 'password123', 'Budget Total');
    const now = new Date();
    for (let index = 0; index < 6; index++) {
      const categoryId = await createCategory(page, `Budget Total ${index}`);
      await createBudget(
        page,
        categoryId,
        100,
        now.getMonth() + 1,
        now.getFullYear()
      );
    }

    const dashboard = await (await page.request.get('/api/dashboard')).json();
    expect(dashboard.budgets).toHaveLength(6);
    await page.goto('/dashboard');
    await expect(page.getByTestId('budgets-widget-card')).toContainText('₹600.00');
  });

  test('a category cannot be parented to its descendant', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('category-cycle'), 'password123', 'Category Cycle');
    const rootId = await createCategory(page, 'Cycle Root');
    const childId = await createCategory(page, 'Cycle Child', '#6366f1', '📁', rootId);

    const response = await page.request.put(`/api/categories/${rootId}`, {
      data: { parentId: childId },
    });
    expect(response.status()).toBe(400);

    const categories = await (await page.request.get('/api/categories')).json();
    const root = categories.categories.find((c: { id: string }) => c.id === rootId);
    expect(root.parentId).toBeNull();
  });

  test('deep-category actions target the selected row and Add resets edit state', async ({
    page,
  }) => {
    await signupAndLogin(page, uniqueEmail('category-deep'), 'password123', 'Category Deep');
    const rootId = await createCategory(page, 'Deep Root');
    const childId = await createCategory(page, 'Deep Child', '#6366f1', '📁', rootId);
    const grandchildId = await createCategory(page, 'Deep Grandchild', '#6366f1', '📁', childId);
    const greatId = await createCategory(page, 'Deep Great', '#6366f1', '📁', grandchildId);

    await page.goto('/dashboard/categories');
    await page.getByTestId(`edit-category-${grandchildId}`).click();
    await expect(page.getByTestId('category-name-input')).toHaveValue('Deep Grandchild');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();

    page.once('dialog', (dialog) => dialog.accept());
    await page.getByTestId(`delete-category-${greatId}`).click();
    await expect(page.getByTestId(`category-row-${greatId}`)).toHaveCount(0);
    await expect(page.getByTestId(`category-row-${grandchildId}`)).toBeVisible();

    await page.getByTestId(`edit-category-${rootId}`).click();
    await page.keyboard.press('Escape');
    await page.getByTestId('add-category-button').click();
    await expect(page.getByRole('heading', { name: 'New Category', exact: true })).toBeVisible();
  });

  test('empty pagination starts at zero', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('empty-page'), 'password123', 'Empty Page');
    await page.goto('/dashboard/transactions');
    await expect(page.getByText('Showing 0 to 0 of 0 transactions')).toBeVisible();
  });
});
