import { test, expect } from '@playwright/test';
import { uniqueEmail, signupAndLogin } from './helpers';

test.describe('Dashboard Pages', () => {
  test.beforeEach(async ({ page }) => {
    // Use a unique email for each test run to avoid conflicts
    const testEmail = uniqueEmail('playwright-dashboard');
    await signupAndLogin(page, testEmail, 'password123', 'Test Dashboard User');
  });

  test('main dashboard loads with stats and charts', async ({ page }) => {
    await page.goto('/dashboard');
    // Use main h1 to avoid strict mode violation with header h1
    await expect(page.locator('main h1:has-text("Dashboard")')).toBeVisible();
    
    // Check stat cards are visible - use the actual text from the component
    await expect(page.locator('text=Total Balance')).toBeVisible();
    await expect(page.locator('text=Income (This Month)')).toBeVisible();
    await expect(page.locator('text=Expenses (This Month)')).toBeVisible();
    await expect(page.locator('text=Credit Card Debt')).toBeVisible();
    
    // Check charts section
    await expect(page.locator('h3:has-text("Spending by Category")')).toBeVisible();
    await expect(page.locator('h3:has-text("Cash Flow")')).toBeVisible();
    await expect(page.locator('h3:has-text("Net Worth")')).toBeVisible();
    await expect(page.locator('h3:has-text("Income vs Expenses")')).toBeVisible();
    
    // Check recent transactions section
    await expect(page.locator('h3:has-text("Recent Transactions")')).toBeVisible();
    
    // Check accounts section
    await expect(page.locator('h3:has-text("Accounts")')).toBeVisible();
  });

  test('accounts page loads and shows account list', async ({ page }) => {
    await page.goto('/dashboard/accounts');
    await expect(page.locator('main h1:has-text("Accounts")')).toBeVisible();
    
    // Should have Add Account button
    await expect(page.locator('main >> button:has-text("Add Account")').first()).toBeVisible();
  });

  test('transactions page loads', async ({ page }) => {
    await page.goto('/dashboard/transactions');
    await expect(page.locator('main h1:has-text("Transactions")')).toBeVisible();
  });

  test('categories page loads with hierarchical tree', async ({ page }) => {
    await page.goto('/dashboard/categories');
    await expect(page.locator('main h1:has-text("Categories")')).toBeVisible();
    
    // Should have Add Category button
    await expect(page.locator('main >> button:has-text("Add Category")').first()).toBeVisible();
  });

  test('budgets page loads with progress bars', async ({ page }) => {
    await page.goto('/dashboard/budgets');
    await expect(page.locator('main h1:has-text("Budgets")')).toBeVisible();
    
    // Should have Add Budget button
    await expect(page.locator('main >> button:has-text("Add Budget")').first()).toBeVisible();
  });

  test('reports page loads with filters and financial summary', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await expect(page.locator('main h1:has-text("Reports & Exports")')).toBeVisible();
    
    // Check filters card - use the card header
    await expect(page.locator('main h3:has-text("Filters")')).toBeVisible();
    await expect(page.locator('text=Start Date')).toBeVisible();
    await expect(page.locator('text=End Date')).toBeVisible();
    
    // Use exact match for Account label in the filter card
    await expect(page.locator('main label:has-text("Account")')).toBeVisible();
    
    // Use exact match for Category label
    await expect(page.locator('main label:has-text("Category")')).toBeVisible();
    
    // Use exact match for Export Format label
    await expect(page.locator('main label:has-text("Export Format")')).toBeVisible();
    
    // Check financial summary card
    await expect(page.locator('text=Financial Summary')).toBeVisible();
    
    // Check transactions card - use the card header with exact match
    await expect(page.locator('main h3:has-text("Transactions")').first()).toBeVisible();
    
    // Check export buttons
    await expect(page.locator('button:has-text("Export")')).toBeVisible();
    await expect(page.locator('button:has-text("Refresh")')).toBeVisible();
  });

  test('sync page loads', async ({ page }) => {
    await page.goto('/dashboard/sync');
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
  });

  test('recurring page loads', async ({ page }) => {
    await page.goto('/dashboard/recurring');
    // Check for the page title - might be different
    await expect(page.locator('main h1')).toBeVisible();
  });

  test('settings page loads', async ({ page }) => {
    await page.goto('/dashboard/settings');
    await expect(page.locator('main h1')).toBeVisible();
  });
});

test.describe('Navigation', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-nav');
    await signupAndLogin(page, testEmail, 'password123', 'Test Nav User');
  });

  test('sidebar navigation works for all dashboard pages', async ({ page }) => {
    const pages = [
      { path: '/dashboard', selector: 'main h1:has-text("Dashboard")' },
      { path: '/dashboard/accounts', selector: 'main h1:has-text("Accounts")' },
      { path: '/dashboard/transactions', selector: 'main h1:has-text("Transactions")' },
      { path: '/dashboard/categories', selector: 'main h1:has-text("Categories")' },
      { path: '/dashboard/budgets', selector: 'main h1:has-text("Budgets")' },
      { path: '/dashboard/reports', selector: 'main h1:has-text("Reports & Exports")' },
      { path: '/dashboard/sync', selector: 'main h1:has-text("CSV Import")' },
      { path: '/dashboard/recurring', selector: 'main h1' },
      { path: '/dashboard/settings', selector: 'main h1' },
    ];

    for (const { path, selector } of pages) {
      await page.goto(`${path}`);
      await expect(page.locator(selector).first()).toBeVisible({ timeout: 15000 });

      // The sidebar link for the current page is marked as active
      const activeLink = page.locator('nav[aria-label="Main navigation"] a[aria-current="page"]');
      await expect(activeLink).toHaveCount(1);
    }
  });
});

test.describe('Reports Page Functionality', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-reports');
    await signupAndLogin(page, testEmail, 'password123', 'Test Reports User');
    await page.goto('/dashboard/reports');
  });

  test('can change export format', async ({ page }) => {
    // Find the export format select trigger - use more specific selector
    const formatSelect = page.locator('main >> text=Format').locator('..').locator('button').first();
    await formatSelect.click();
    await page.click('text=JSON');
    // Just verify the selection worked by checking the trigger text
    await expect(formatSelect).toContainText('JSON');
  });

  test('can filter by date range', async ({ page }) => {
    // Fill start date
    const startDateInput = page.locator('input[id="startDate"]');
    await startDateInput.fill('2024-01-01');
    
    // Fill end date
    const endDateInput = page.locator('input[id="endDate"]');
    await endDateInput.fill('2024-12-31');
  });

  test('can filter by account', async ({ page }) => {
    const accountSelect = page.locator('main >> text=All accounts').first();
    await accountSelect.click();
    // Just verify dropdown opens - look for the content
    await expect(page.locator('[role="listbox"]')).toBeVisible();
  });

  test('can filter by category', async ({ page }) => {
    const categorySelect = page.locator('main >> text=All categories').first();
    await categorySelect.click();
    // Just verify dropdown opens
    await expect(page.locator('[role="listbox"]')).toBeVisible();
  });
});