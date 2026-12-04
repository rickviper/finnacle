import { test, expect } from '@playwright/test';
import { createBudget, createCategory, createTransaction, selectRadixOption, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Budget CRUD + Progress', () => {
  let categoryId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-budgets');
    await signupAndLogin(page, testEmail, 'password123', 'Test Budgets User');
    
    // Create a test category for budgets
    categoryId = await createCategory(page, 'Test Budget Category', '#3b82f6', '💰');
    expect(categoryId).toBeTruthy();
  });

  test('can create a budget via API', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const response = await page.request.post('/api/budgets', {
      data: {
        categoryId,
        amount: 500,
        month: currentMonth,
        year: currentYear,
        rollover: false,
      },
    });
    
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.budget).toBeDefined();
    expect(data.budget.amount).toBe(500);
    expect(data.budget.month).toBe(currentMonth);
    expect(data.budget.year).toBe(currentYear);
    expect(data.budget.rollover).toBe(false);
    expect(data.budget.spent).toBe(0);
    expect(data.budget.categoryId).toBe(categoryId);
  });

  test('can create budget with rollover enabled', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const response = await page.request.post('/api/budgets', {
      data: {
        categoryId,
        amount: 1000,
        month: currentMonth,
        year: currentYear,
        rollover: true,
      },
    });
    
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.budget.rollover).toBe(true);
  });

  test('can list all budgets', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    // Create two budgets
    await page.request.post('/api/budgets', {
      data: { categoryId, amount: 300, month: currentMonth, year: currentYear },
    });
    
    const cat2Id = await createCategory(page, 'Budget Category 2', '#22c55e', '📦');
    await page.request.post('/api/budgets', {
      data: { categoryId: cat2Id, amount: 400, month: currentMonth, year: currentYear },
    });

    const response = await page.request.get('/api/budgets');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.budgets).toBeDefined();
    expect(Array.isArray(data.budgets)).toBe(true);
    expect(data.budgets.length).toBeGreaterThanOrEqual(2);
  });

  test('can get a single budget', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const createResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 600, month: currentMonth, year: currentYear },
    });
    const created = await createResponse.json();
    const budgetId = created.budget.id;

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    expect(getResponse.ok()).toBeTruthy();
    const data = await getResponse.json();
    expect(data.budget.id).toBe(budgetId);
    expect(data.budget.amount).toBe(600);
  });

  test('can update a budget', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const createResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 200, month: currentMonth, year: currentYear },
    });
    const created = await createResponse.json();
    const budgetId = created.budget.id;

    const updateResponse = await page.request.put(`/api/budgets/${budgetId}`, {
      data: {
        amount: 800,
        rollover: true,
      },
    });
    
    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.budget.amount).toBe(800);
    expect(updated.budget.rollover).toBe(true);
  });

  test('can delete a budget', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const createResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 100, month: currentMonth, year: currentYear },
    });
    const created = await createResponse.json();
    const budgetId = created.budget.id;

    const deleteResponse = await page.request.delete(`/api/budgets/${budgetId}`);
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteData = await deleteResponse.json();
    expect(deleteData.success).toBe(true);

    // Verify it's deleted
    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    expect(getResponse.status()).toBe(404);
  });

  test('prevents duplicate budget for same category/month/year', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    // Create first budget
    const response1 = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    expect(response1.ok()).toBeTruthy();

    // Try to create duplicate
    const response2 = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 600, month: currentMonth, year: currentYear },
    });
    expect(response2.status()).toBe(400);
  });

  test('validates budget creation input', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    // Test missing categoryId
    const response1 = await page.request.post('/api/budgets', {
      data: { amount: 500, month: currentMonth, year: currentYear },
    });
    expect(response1.status()).toBe(400);

    // Test missing amount
    const response2 = await page.request.post('/api/budgets', {
      data: { categoryId, month: currentMonth, year: currentYear },
    });
    expect(response2.status()).toBe(400);

    // Test invalid month (0)
    const response3 = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: 0, year: currentYear },
    });
    expect(response3.status()).toBe(400);

    // Test invalid month (13)
    const response4 = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: 13, year: currentYear },
    });
    expect(response4.status()).toBe(400);

    // Test negative amount
    const response5 = await page.request.post('/api/budgets', {
      data: { categoryId, amount: -100, month: currentMonth, year: currentYear },
    });
    expect(response5.status()).toBe(400);
  });

  test('enforces user isolation for budgets', async ({ page, browser }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const createResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    const created = await createResponse.json();
    const budgetId = created.budget.id;

    // Create second user in a separate context so the session cookie is isolated
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await signupAndLogin(page2, uniqueEmail('playwright-budgets-other'), 'password123', 'Other User');

    // Try to access first user's budget - should get 404
    const getResponse = await page2.request.get(`/api/budgets/${budgetId}`);
    expect(getResponse.status()).toBe(404);

    // Try to update - should get 404
    const updateResponse = await page2.request.put(`/api/budgets/${budgetId}`, {
      data: { amount: 9999 },
    });
    expect(updateResponse.status()).toBe(404);

    // Try to delete - should get 404
    const deleteResponse = await page2.request.delete(`/api/budgets/${budgetId}`);
    expect(deleteResponse.status()).toBe(404);

    await context2.close();
  });
});

test.describe('Budget Progress Tracking', () => {
  let categoryId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-budget-progress');
    await signupAndLogin(page, testEmail, 'password123', 'Test Budget Progress User');
    
    categoryId = await createCategory(page, 'Progress Category', '#ef4444', '📊');
    expect(categoryId).toBeTruthy();
  });

  test('tracks spent amount correctly', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    // Create budget
    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 1000, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    // Create account for transactions
    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Test Checking', type: 'CHECKING', balance: 5000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Add expense transactions (negative amounts)
    await createTransaction(page, accountId, categoryId, -150, 'Test Merchant 1');
    await createTransaction(page, accountId, categoryId, -250, 'Test Merchant 2');

    // Check budget progress
    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.spent).toBe(400); // 150 + 250
    expect(data.budget.amount).toBe(1000);
    expect(data.budget.remaining).toBe(600);
    expect(data.budget.percentUsed).toBe(40); // 400/1000 * 100
  });

  test('calculates progress percentage (percentUsed)', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Progress Account', type: 'CHECKING', balance: 2000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend 300 out of 500 = 60%
    await createTransaction(page, accountId, categoryId, -300, 'Big Purchase');

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.spent).toBe(300);
    expect(data.budget.percentUsed).toBe(60); // 300/500 * 100
  });

  test('shows over-budget when spent exceeds amount', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 200, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Over Budget Account', type: 'CHECKING', balance: 1000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend 300 on a 200 budget = 150%
    await createTransaction(page, accountId, categoryId, -300, 'Over Budget');

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.spent).toBe(300);
    expect(data.budget.amount).toBe(200);
    expect(data.budget.remaining).toBe(-100);
    expect(data.budget.percentUsed).toBe(150); // 300/200 * 100
  });

  test('ignores pending transactions in spent calculation', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Pending Account', type: 'CHECKING', balance: 1000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Add pending transaction (should NOT count)
    await createTransaction(page, accountId, categoryId, -100, 'Pending Transaction', new Date().toISOString(), true);

    // Add confirmed transaction (should count)
    await createTransaction(page, accountId, categoryId, -200, 'Confirmed Transaction');

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.spent).toBe(200); // Only confirmed transaction
    expect(data.budget.percentUsed).toBe(40);
  });

  test('filters transactions by date range (month/year)', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear;

    // Create budget for current month
    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Date Filter Account', type: 'CHECKING', balance: 2000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Transaction in current month (should count)
    await createTransaction(page, accountId, categoryId, -100, 'Current Month');

    // Transaction in last month (should NOT count for current month budget)
    const lastMonthDate = new Date();
    lastMonthDate.setMonth(lastMonth - 1);
    lastMonthDate.setFullYear(lastMonthYear);
    
    await createTransaction(page, accountId, categoryId, -200, 'Last Month', lastMonthDate.toISOString());

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.spent).toBe(100); // Only current month transaction
  });

  test('rollover carries unused amount to next month', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;
    const nextMonthYear = currentMonth === 12 ? currentYear + 1 : currentYear;

    // Create budget with rollover
    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear, rollover: true },
    });
    const budgetData = await budgetResponse.json();
    expect(budgetData.budget).toBeTruthy();

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Rollover Account', type: 'CHECKING', balance: 2000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend only 100 out of 500
    await createTransaction(page, accountId, categoryId, -100, 'Small Spend');

    // Create next month's budget (should include rollover)
    const nextMonthResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: nextMonth, year: nextMonthYear, rollover: true },
    });
    const nextMonthData = await nextMonthResponse.json();
    
    // Next month keeps its base amount and carries the rollover separately
    // (the carry must not be baked into `amount`, or it would compound).
    expect(nextMonthData.budget.amount).toBe(500); // base amount
    expect(nextMonthData.budget.rolloverAmount).toBe(400); // 500 - 100 spent
    expect(nextMonthData.budget.totalAmount).toBe(900); // effective budget
  });

  test('rollover disabled does not carry over', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;
    const nextMonthYear = currentMonth === 12 ? currentYear + 1 : currentYear;

    // Create budget WITHOUT rollover
    await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear, rollover: false },
    });

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'No Rollover Account', type: 'CHECKING', balance: 2000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend only 100
    await createTransaction(page, accountId, categoryId, -100, 'Small Spend');

    // Create next month's budget (should NOT include rollover)
    const nextMonthResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: nextMonth, year: nextMonthYear, rollover: false },
    });
    const nextMonthData = await nextMonthResponse.json();
    
    // Next month should have only base amount
    expect(nextMonthData.budget.amount).toBe(500); // No rollover
  });
});

test.describe('Budget Alerts & Notifications', () => {
  let categoryId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-budget-alerts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Budget Alerts User');
    
    categoryId = await createCategory(page, 'Alert Category', '#f59e0b', '⚠️');
    expect(categoryId).toBeTruthy();
  });

  test('budget at 80% triggers warning threshold (percentUsed)', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 500, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Warning Account', type: 'CHECKING', balance: 1000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend 400 out of 500 = 80%
    await createTransaction(page, accountId, categoryId, -400, 'Warning Threshold');

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.percentUsed).toBe(80);
  });

  test('budget at 100% triggers critical threshold (percentUsed)', async ({ page }) => {
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();

    const budgetResponse = await page.request.post('/api/budgets', {
      data: { categoryId, amount: 300, month: currentMonth, year: currentYear },
    });
    const budgetData = await budgetResponse.json();
    const budgetId = budgetData.budget.id;

    const accountResponse = await page.request.post('/api/accounts', {
      data: { name: 'Critical Account', type: 'CHECKING', balance: 1000 },
    });
    const accountData = await accountResponse.json();
    const accountId = accountData.account.id;

    // Spend exactly 300 = 100%
    await createTransaction(page, accountId, categoryId, -300, 'Critical Threshold');

    const getResponse = await page.request.get(`/api/budgets/${budgetId}`);
    const data = await getResponse.json();
    
    expect(data.budget.percentUsed).toBe(100);
    expect(data.budget.remaining).toBe(0);
  });
});

test.describe('Budgets Page UI', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-budgets-ui');
    await signupAndLogin(page, testEmail, 'password123', 'Test Budgets UI User');

    // The UI needs at least one category to populate the category select
    const seededCategoryId = await createCategory(page, 'UI Budget Category', '#3b82f6', '💰');
    expect(seededCategoryId).toBeTruthy();

    // A second category so the UI-created budget doesn't collide with the seeded one
    const uiCategoryId = await createCategory(page, 'UI Budget Category 2', '#22c55e', '📦');
    expect(uiCategoryId).toBeTruthy();

    // Seed a budget so the progress-bar assertions have something to render
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    await createBudget(page, seededCategoryId, 750, currentMonth, currentYear);
  });

  test('budgets page loads with progress bars', async ({ page }) => {
    await page.goto('/dashboard/budgets');
    await expect(page).toHaveURL(/.*dashboard\/budgets/);
    
    // Check for budgets page
    await expect(page.locator('h1:has-text("Budgets")')).toBeVisible({ timeout: 10000 });
  });

  test('can create budget via UI', async ({ page }) => {
    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');
    
    // Wait for add budget button to be visible
    await expect(page.locator('[data-testid="add-budget-button"]')).toBeVisible({ timeout: 10000 });
    
    // Click add budget button
    await page.click('[data-testid="add-budget-button"]');
    
    // Wait for dialog to open and be visible
    await page.waitForSelector('[data-testid="dialog-content"]', { state: 'visible', timeout: 5000 });
    
    // Pick a category from the Radix select
    await selectRadixOption(page, 'budget-category-select', /^UI Budget Category 2$/);
    
    await page.fill('[data-testid="budget-amount-input"]', '500');

    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    const monthName = [
      'January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December',
    ][currentMonth - 1];

    await selectRadixOption(page, 'budget-month-select', monthName);
    await selectRadixOption(page, 'budget-year-select', String(currentYear));

    await page.click('[data-testid="budget-submit-button"]');
    
    // Wait for dialog to close
    await page.waitForSelector('[data-testid="dialog-content"]', { state: 'hidden', timeout: 15000 });
    
    // Wait for page to update
    await page.waitForLoadState('domcontentloaded');
    await page.waitForTimeout(1000);
    
    // Verify the new budget card appears with the amount we entered
    const created = page.locator('[data-testid^="budget-card-"]', { hasText: '₹500.00' });
    await expect(created.first()).toBeVisible({ timeout: 10000 });
  });

  test('shows progress bars for each budget', async ({ page }) => {
    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');

    // Check for progress bars
    const progressBars = page.locator('[data-testid^="budget-progress-"]');
    await expect(progressBars.first()).toBeVisible({ timeout: 10000 });
    
    // Check for budget cards
    const budgetCards = page.locator('[data-testid^="budget-card-"]');
    await expect(budgetCards.first()).toBeVisible({ timeout: 10000 });
  });

  test('navigating to another month refetches the budgets', async ({ page }) => {
    const now = new Date();
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    // A budget in the previous month only
    const previousMonth = currentMonth === 1 ? 12 : currentMonth - 1;
    const previousYear = currentMonth === 1 ? currentYear - 1 : currentYear;
    const categoryId = await createCategory(page, 'Nav Month Category', '#8b5cf6', '🗓️');
    expect(categoryId).toBeTruthy();
    const previousBudgetId = await createBudget(page, categoryId, 400, previousMonth, previousYear);
    const previousMonthName = new Date(previousYear, previousMonth - 1, 1).toLocaleString(
      'en-US',
      { month: 'long' }
    );

    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');

    // Wait for the initial fetch before clicking the month stepper, which is
    // disabled while the page is loading.
    await expect(page.locator('[data-testid^="budget-card-"]').first()).toBeVisible();

    // The selected month replaces the list rather than appending to it.
    await page.locator('button:has(svg.lucide-chevron-left)').first().click();
    await expect(page.getByTestId(`budget-card-${previousBudgetId}`)).toBeVisible();
    await expect(page.locator('[data-testid^="budget-card-"]')).toHaveCount(1);
    await expect(
      page.getByRole('heading', { name: `${previousMonthName} ${previousYear} Budgets`, exact: true })
    ).toBeVisible();
  });
});

test.describe('Rollover integrity', () => {
  test('unused rollover survives more than one month', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('rollover-chain'), 'password123', 'Rollover Chain');
    const categoryId = await createCategory(page, 'Rollover Chain Category');
    const now = new Date();
    const firstMonth = now.getMonth() + 1;
    const firstYear = now.getFullYear();
    const secondDate = new Date(firstYear, firstMonth, 1);
    const thirdDate = new Date(firstYear, firstMonth + 1, 1);

    await createBudget(page, categoryId, 100, firstMonth, firstYear, true);
    await createBudget(
      page,
      categoryId,
      100,
      secondDate.getMonth() + 1,
      secondDate.getFullYear(),
      true
    );
    const thirdId = await createBudget(
      page,
      categoryId,
      100,
      thirdDate.getMonth() + 1,
      thirdDate.getFullYear(),
      true
    );

    const third = await (await page.request.get(`/api/budgets/${thirdId}`)).json();
    expect(third.budget.rolloverAmount).toBe(200);
    expect(third.budget.totalAmount).toBe(300);
  });

  test('disabling rollover clears carry and enabling it recalculates', async ({ page }) => {
    await signupAndLogin(page, uniqueEmail('rollover-toggle'), 'password123', 'Rollover Toggle');
    const categoryId = await createCategory(page, 'Rollover Toggle Category');
    const now = new Date();
    const previousDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    await createBudget(
      page,
      categoryId,
      100,
      previousDate.getMonth() + 1,
      previousDate.getFullYear(),
      true
    );
    const currentId = await createBudget(
      page,
      categoryId,
      100,
      now.getMonth() + 1,
      now.getFullYear(),
      true
    );

    const disabled = await page.request.put(`/api/budgets/${currentId}`, {
      data: { rollover: false },
    });
    expect(disabled.ok()).toBeTruthy();
    const disabledBudget = await (
      await page.request.get(`/api/budgets/${currentId}`)
    ).json();
    expect(disabledBudget.budget.rolloverAmount).toBe(0);
    expect(disabledBudget.budget.totalAmount).toBe(100);

    const enabled = await page.request.put(`/api/budgets/${currentId}`, {
      data: { rollover: true },
    });
    expect(enabled.ok()).toBeTruthy();
    const enabledBudget = await (
      await page.request.get(`/api/budgets/${currentId}`)
    ).json();
    expect(enabledBudget.budget.rolloverAmount).toBe(100);
    expect(enabledBudget.budget.totalAmount).toBe(200);
  });
});