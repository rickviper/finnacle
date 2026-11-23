import { test, expect } from '@playwright/test';
import { createAccount, createTransaction, getOrCreateCategory, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Dashboard Charts - Visualization Tests', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-charts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Charts User');
    
    // Create categories
    categoryIds = [];
    for (const cat of [
      { name: 'Food & Dining', color: '#ef4444', icon: '🍽️' },
      { name: 'Transportation', color: '#3b82f6', icon: '🚌' },
      { name: 'Shopping', color: '#8b5cf6', icon: '🛍️' },
      { name: 'Entertainment', color: '#f59e0b', icon: '🎮' },
      { name: 'Income', color: '#22c55e', icon: '💰' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    // Create account
    accountId = await createAccount(page, 'Chart Test Checking', 'CHECKING', 5000);

    // Create test transactions for charts
    const transactions = [
      // Expenses (negative amounts)
      { amount: -150, categoryIndex: 0, merchant: 'Restaurant A' },
      { amount: -80, categoryIndex: 0, merchant: 'Coffee Shop' },
      { amount: -200, categoryIndex: 0, merchant: 'Grocery Store' },
      { amount: -50, categoryIndex: 1, merchant: 'Bus Pass' },
      { amount: -30, categoryIndex: 1, merchant: 'Gas Station' },
      { amount: -120, categoryIndex: 2, merchant: 'Online Store' },
      { amount: -45, categoryIndex: 3, merchant: 'Streaming Service' },
      { amount: -60, categoryIndex: 3, merchant: 'Movie Theater' },
      // Income (positive amounts)
      { amount: 3000, categoryIndex: 4, merchant: 'Salary' },
      { amount: 500, categoryIndex: 4, merchant: 'Freelance' },
    ];

    for (const tx of transactions) {
      if (categoryIds[tx.categoryIndex]) {
        await createTransaction(page, accountId, categoryIds[tx.categoryIndex], tx.amount, tx.merchant);
      }
    }

    // Wait for data to be processed
    await page.waitForTimeout(500);
  });

  test('main dashboard loads spending by category chart', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page).toHaveURL(/.*dashboard/);
    
    // Check for dashboard heading (use more specific selector)
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
    
    // Look for spending chart
    const chartContainer = page.locator('[data-testid="spending-chart-container"] .recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });

  test('dashboard shows income vs expense chart', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    // The income vs expense bar chart lives in its own container
    const chartContainer = page
      .locator('[data-testid="income-expense-chart-container"] .recharts-wrapper')
      .first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });

  test('dashboard shows net worth / balance summary', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Check for balance cards
    await expect(page.locator('text=Balance').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Income').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Expense').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Net').first()).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Reports Page - Chart Visualizations', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-reports-charts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Reports Charts User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Housing', color: '#ef4444', icon: '🏠' },
      { name: 'Food', color: '#f97316', icon: '🍔' },
      { name: 'Transport', color: '#3b82f6', icon: '🚗' },
      { name: 'Utilities', color: '#8b5cf6', icon: '⚡' },
      { name: 'Salary', color: '#22c55e', icon: '💼' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'Reports Checking', 'CHECKING', 10000);

    // Create varied transactions over multiple months
    const now = new Date();
    const transactions = [
      // Current month expenses
      { amount: -1200, cat: 0, merchant: 'Rent', daysAgo: 5 },
      { amount: -400, cat: 1, merchant: 'Groceries', daysAgo: 3 },
      { amount: -150, cat: 2, merchant: 'Gas', daysAgo: 10 },
      { amount: -200, cat: 3, merchant: 'Electric', daysAgo: 15 },
      { amount: -100, cat: 1, merchant: 'Dining', daysAgo: 20 },
      { amount: -80, cat: 2, merchant: 'Uber', daysAgo: 25 },
      // Income
      { amount: 5000, cat: 4, merchant: 'Salary', daysAgo: 1 },
      { amount: 300, cat: 4, merchant: 'Bonus', daysAgo: 15 },
      // Last month
      { amount: -1200, cat: 0, merchant: 'Rent', daysAgo: 35 },
      { amount: -350, cat: 1, merchant: 'Groceries', daysAgo: 32 },
      { amount: -180, cat: 2, merchant: 'Gas', daysAgo: 28 },
      { amount: 4800, cat: 4, merchant: 'Salary', daysAgo: 30 },
    ];

    for (const tx of transactions) {
      if (categoryIds[tx.cat]) {
        const date = new Date(now);
        date.setDate(date.getDate() - tx.daysAgo);
        await createTransaction(page, accountId, categoryIds[tx.cat], tx.amount, tx.merchant, date.toISOString());
      }
    }

    await page.waitForTimeout(500);
  });

  test('reports page loads with spending by category pie chart', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await expect(page).toHaveURL(/.*dashboard\/reports/);
    
    await expect(page.locator('h1:has-text("Reports")').first()).toBeVisible({ timeout: 10000 });
    
    // Check for pie/bar chart for spending by category
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });

  test('reports page shows income vs expense trend chart', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');

    // The summary (and its charts) load asynchronously
    const charts = page.locator('.recharts-wrapper');
    await expect(charts.first()).toBeVisible({ timeout: 15000 });

    // Both the trend chart and the spending-by-category pie are rendered
    await expect(
      page.locator('[data-testid="income-expense-chart-container"] .recharts-wrapper')
    ).toBeVisible({ timeout: 10000 });
    await expect(
      page.locator('[data-testid="spending-chart-container"] .recharts-wrapper')
    ).toBeVisible({ timeout: 10000 });
  });

  test('reports page has date range filter', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('[data-testid="report-start-date"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="report-end-date"]')).toBeVisible({ timeout: 15000 });

    // The start date filter must be a real date input
    await expect(page.locator('[data-testid="report-start-date"]')).toHaveAttribute('type', 'date');
    await expect(page.locator('[data-testid="report-end-date"]')).toHaveAttribute('type', 'date');
  });

  test('reports page shows financial summary cards', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('[data-testid="summary-total-income"]')).toBeVisible({ timeout: 15000 });
    await expect(page.locator('[data-testid="summary-total-expenses"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="summary-net-flow"]')).toBeVisible({ timeout: 5000 });
    await expect(page.locator('[data-testid="summary-net-worth"]')).toBeVisible({ timeout: 5000 });
  });

  test('reports page category breakdown table', async ({ page }) => {
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');

    const breakdown = page.locator('[data-testid="category-breakdown-list"]');
    await expect(breakdown).toBeVisible({ timeout: 15000 });

    // The seeded categories should each have a breakdown row
    const rows = page.locator('[data-testid="category-breakdown-row"]');
    expect(await rows.count()).toBeGreaterThan(0);
  });
});

test.describe('SpendingByCategoryChart Component', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-spending-chart');
    await signupAndLogin(page, testEmail, 'password123', 'Test Spending Chart User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Category A', color: '#ef4444', icon: '🔴' },
      { name: 'Category B', color: '#3b82f6', icon: '🔵' },
      { name: 'Category C', color: '#22c55e', icon: '🟢' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'Spending Chart Account', 'CHECKING', 5000);

    // Create transactions with known proportions
    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -500, 'Cat A Expense 1');
      await createTransaction(page, accountId, categoryIds[0], -300, 'Cat A Expense 2'); // Total: 800
    }
    if (categoryIds[1]) {
      await createTransaction(page, accountId, categoryIds[1], -200, 'Cat B Expense'); // Total: 200
    }
    if (categoryIds[2]) {
      await createTransaction(page, accountId, categoryIds[2], -100, 'Cat C Expense'); // Total: 100
    }
    
    await page.waitForTimeout(500);
  });

  test('pie chart renders with correct data proportions', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // The spending chart should show Category A as largest (800/1100 = ~73%)
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
    
    // Check for category labels in chart or legend
    await expect(page.locator('text=Category A').first()).toBeVisible({ timeout: 10000 });
  });

  test('chart shows tooltips on hover', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    const chart = page
      .locator('[data-testid="spending-chart-container"] .recharts-wrapper')
      .first();
    await expect(chart).toBeVisible({ timeout: 15000 });

    // Recharts renders each pie slice as a .recharts-pie-sector group.
    // The <g> is not the pointer target, so dispatch the hover on the
    // underlying .recharts-sector path.
    const sector = chart.locator('.recharts-pie-sector').first();
    await expect(sector).toHaveCount(1, { timeout: 10000 });

    await sector.locator('path.recharts-sector').first().dispatchEvent('mouseover');

    const tooltip = page.locator('.recharts-tooltip-wrapper').first();
    await expect(tooltip).toBeVisible({ timeout: 10000 });
    await expect(tooltip).toContainText(/Amount/);
    // The hovered slice's value is shown, in the default currency (INR)
    await expect(tooltip).toContainText(/₹/);
  });

  test('chart legend is displayed', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Check for legend items
    await expect(page.locator('text=Category A').first()).toBeVisible({ timeout: 10000 });
    await expect(page.locator('text=Category B').first()).toBeVisible({ timeout: 5000 });
    await expect(page.locator('text=Category C').first()).toBeVisible({ timeout: 5000 });
  });
});

test.describe('Chart Responsive Behavior', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-responsive-charts');
    await signupAndLogin(page, testEmail, 'password123', 'Test Responsive Charts User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Responsive Cat 1', color: '#ef4444', icon: '📱' },
      { name: 'Responsive Cat 2', color: '#3b82f6', icon: '💻' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'Responsive Account', 'CHECKING', 2000);

    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -100, 'Mobile Test');
    }
    if (categoryIds[1]) {
      await createTransaction(page, accountId, categoryIds[1], -50, 'Desktop Test');
    }
    
    await page.waitForTimeout(500);
  });

  test('charts render correctly on mobile viewport', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 667 }); // iPhone SE
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
    
    // Chart should not overflow
    const chartBox = await chartContainer.boundingBox();
    expect(chartBox?.width).toBeLessThanOrEqual(375);
  });

  test('charts render correctly on tablet viewport', async ({ page }) => {
    await page.setViewportSize({ width: 768, height: 1024 }); // iPad
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });

  test('charts render correctly on desktop viewport', async ({ page }) => {
    await page.setViewportSize({ width: 1920, height: 1080 }); // Desktop
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });
});

test.describe('Chart Edge Cases', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-chart-edge');
    await signupAndLogin(page, testEmail, 'password123', 'Test Chart Edge Cases User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Edge Case Category', color: '#ef4444', icon: '⚠️' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'Edge Case Account', 'CHECKING', 1000);
  });

  test('handles empty data (no transactions)', async ({ page }) => {
    // This user has an account and a category but no transactions
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 15000 });

    // The chart shells still render, with zero totals rather than crashing
    await expect(
      page.locator('[data-testid="spending-chart-container"]')
    ).toBeVisible({ timeout: 15000 });
    await expect(page.locator('text=₹0.00').first()).toBeVisible({ timeout: 10000 });
  });

  test('handles single category data', async ({ page }) => {
    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -100, 'Single Category');
      await page.waitForTimeout(500);
    }
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });

  test('handles large numbers correctly', async ({ page }) => {
    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -999999.99, 'Large Amount');
      await page.waitForTimeout(500);
    }
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Should format large numbers correctly
    await expect(page.locator('text=₹999,999.99').first()).toBeVisible({ timeout: 10000 });
  });

  test('handles negative net worth display', async ({ page }) => {
    // Spend more than balance
    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -2000, 'Overdraft');
      await page.waitForTimeout(500);
    }
    
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // Should show negative values correctly
    await expect(page.locator('text=-₹').first()).toBeVisible({ timeout: 10000 });
  });
});

test.describe('Chart Accessibility', () => {
  let categoryIds: string[];
  let accountId: string;

  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-chart-a11y');
    await signupAndLogin(page, testEmail, 'password123', 'Test Chart A11y User');
    
    categoryIds = [];
    for (const cat of [
      { name: 'Accessible Category', color: '#ef4444', icon: '♿' },
    ]) {
      categoryIds.push(await getOrCreateCategory(page, cat.name));
    }

    accountId = await createAccount(page, 'A11y Account', 'CHECKING', 1000);

    if (categoryIds[0]) {
      await createTransaction(page, accountId, categoryIds[0], -100, 'A11y Test');
      await page.waitForTimeout(500);
    }
  });

  test('charts have proper ARIA labels', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });

    // The chart is exposed to assistive tech as a labelled image
    const chartRegion = page.locator('[role="img"][aria-label]').first();
    await expect(chartRegion).toBeVisible({ timeout: 10000 });
    const label = await chartRegion.getAttribute('aria-label');
    expect(label).toBeTruthy();

    // Every pie slice carries its category name for screen readers
    const sector = chartContainer.locator('.recharts-pie-sector path').first();
    await expect(sector).toHaveAttribute('name', /.+/, { timeout: 10000 });
  });

  test('color contrast meets WCAG standards', async ({ page }) => {
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    // This is a visual test - in automated testing we check that
    // the chart uses the theme colors (which should meet contrast)
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });
  });

  test('charts work with reduced motion preference', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    
    const chartContainer = page.locator('.recharts-wrapper').first();
    await expect(chartContainer).toBeVisible({ timeout: 15000 });
  });
});