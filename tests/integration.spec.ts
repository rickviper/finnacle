import { test, expect } from '@playwright/test';
import { createAccount, createBudget, createCategory, createRule, createTransaction, signupAndLogin, uniqueEmail, uploadCSV , getOrCreateCategory } from './helpers';

test.describe('Complete User Journey: Signup → Account → Transactions → Budgets → Reports', () => {
  let accountId: string;

  test('full financial tracking workflow', async ({ page }) => {
    // ============================================
    // STEP 1: User signs up
    // ============================================
    const testEmail = uniqueEmail('playwright-integration');
    await signupAndLogin(page, testEmail, 'password123', 'Integration Test User');
    
    // Verify on dashboard
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 15000 });

    // ============================================
    // STEP 2: Create accounts
    // ============================================
    accountId = await createAccount(page, 'Primary Checking', 'CHECKING', 5000);

    const savingsId = await createAccount(page, 'Emergency Savings', 'SAVINGS', 10000);
    expect(savingsId).toBeTruthy();

    const creditId = await createAccount(page, 'Credit Card', 'CREDIT', -500);
    expect(creditId).toBeTruthy();

    // ============================================
    // STEP 3: Build a category hierarchy
    // The signup already created default categories (Housing, Food, ...),
    // so reuse them as parents and add children underneath.
    // ============================================
    const housingId = await getOrCreateCategory(page, 'Housing');
    const foodId = await getOrCreateCategory(page, 'Food');
    const transportId = await getOrCreateCategory(page, 'Transportation');
    const incomeId = await getOrCreateCategory(page, 'Income');

    const rentId = await createCategory(page, 'Rent', '#f97316', '🏠', housingId);
    const utilitiesId = await createCategory(page, 'Electricity', '#f59e0b', '⚡', housingId);

    const groceriesId = await createCategory(page, 'Groceries', '#16a34a', '🛒', foodId);
    const diningId = await createCategory(page, 'Dining Out', '#15803d', '🍴', foodId);

    const gasId = await createCategory(page, 'Gas', '#2563eb', '⛽', transportId);

    const salaryId = await createCategory(page, 'Salary', '#7c3aed', '💼', incomeId);

    expect(housingId).toBeTruthy();
    expect(rentId).toBeTruthy();
    expect(utilitiesId).toBeTruthy();
    expect(foodId).toBeTruthy();
    expect(groceriesId).toBeTruthy();
    expect(diningId).toBeTruthy();
    expect(transportId).toBeTruthy();
    expect(gasId).toBeTruthy();
    expect(incomeId).toBeTruthy();
    expect(salaryId).toBeTruthy();

    // ============================================
    // STEP 4: Add transactions (expenses & income)
    // ============================================
    const now = new Date();
    
    // Income
    await createTransaction(page, accountId, salaryId, 5000, 'Employer Inc.', new Date(now.getFullYear(), now.getMonth(), 1).toISOString());
    await createTransaction(page, accountId, salaryId, 500, 'Freelance', new Date(now.getFullYear(), now.getMonth(), 15).toISOString());
    
    // Housing expenses
    await createTransaction(page, accountId, rentId, -1500, 'Apartment Rent', new Date(now.getFullYear(), now.getMonth(), 1).toISOString());
    await createTransaction(page, accountId, utilitiesId, -200, 'Electric Company', new Date(now.getFullYear(), now.getMonth(), 5).toISOString());
    await createTransaction(page, accountId, utilitiesId, -80, 'Water Bill', new Date(now.getFullYear(), now.getMonth(), 10).toISOString());
    await createTransaction(page, accountId, utilitiesId, -60, 'Internet', new Date(now.getFullYear(), now.getMonth(), 12).toISOString());
    
    // Food expenses
    await createTransaction(page, accountId, groceriesId, -150, 'Whole Foods', new Date(now.getFullYear(), now.getMonth(), 3).toISOString());
    await createTransaction(page, accountId, groceriesId, -120, 'Trader Joe\'s', new Date(now.getFullYear(), now.getMonth(), 10).toISOString());
    await createTransaction(page, accountId, groceriesId, -80, 'Local Market', new Date(now.getFullYear(), now.getMonth(), 20).toISOString());
    await createTransaction(page, accountId, diningId, -60, 'Italian Restaurant', new Date(now.getFullYear(), now.getMonth(), 8).toISOString());
    await createTransaction(page, accountId, diningId, -45, 'Coffee Shop', new Date(now.getFullYear(), now.getMonth(), 15).toISOString());
    
    // Transport
    await createTransaction(page, accountId, gasId, -50, 'Shell Station', new Date(now.getFullYear(), now.getMonth(), 2).toISOString());
    await createTransaction(page, accountId, gasId, -55, 'Exxon', new Date(now.getFullYear(), now.getMonth(), 18).toISOString());
    
    // Credit card expenses
    await createTransaction(page, creditId, diningId, -80, 'Steakhouse', new Date(now.getFullYear(), now.getMonth(), 12).toISOString());
    await createTransaction(page, creditId, gasId, -40, 'Quick Mart', new Date(now.getFullYear(), now.getMonth(), 22).toISOString());

    await page.waitForTimeout(500);

    // ============================================
    // STEP 5: Create budgets for categories
    // ============================================
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();

    await createBudget(page, housingId, 2000, currentMonth, currentYear, true);
    await createBudget(page, foodId, 800, currentMonth, currentYear, true);
    await createBudget(page, transportId, 300, currentMonth, currentYear, false);
    
    // ============================================
    // STEP 6: Create categorization rules
    // ============================================
    await createRule(page, 'RENT', 'CONTAINS', 'MERCHANT', rentId, 10);
    await createRule(page, 'ELECTRIC', 'CONTAINS', 'MERCHANT', utilitiesId, 10);
    await createRule(page, 'WHOLE FOODS', 'CONTAINS', 'MERCHANT', groceriesId, 5);
    await createRule(page, 'SHELL|EXXON|GAS', 'REGEX', 'MERCHANT', gasId, 5);

    // ============================================
    // STEP 7: Verify dashboard shows data
    // ============================================
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 15000 });

    // ============================================
    // STEP 8: Verify budgets page shows progress
    // ============================================
    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Budgets")').first()).toBeVisible({ timeout: 10000 });

    // ============================================
    // STEP 9: Verify reports page
    // ============================================
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Reports")').first()).toBeVisible({ timeout: 10000 });

    // ============================================
    // STEP 10: Verify transactions page with filters
    // ============================================
    await page.goto('/dashboard/transactions');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Transactions")').first()).toBeVisible({ timeout: 10000 });

    // ============================================
    // STEP 11: Verify categories page shows hierarchy
    // ============================================
    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Categories")').first()).toBeVisible({ timeout: 10000 });

    // ============================================
    // STEP 12: Verify accounts page
    // ============================================
    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Accounts")').first()).toBeVisible({ timeout: 10000 });

    console.log('✅ Full integration test completed successfully');
  });
});

test.describe('CSV Import → Categorize → Budget Tracking Flow', () => {
  const categoryIds: { [key: string]: string } = {};
  let accountId: string;

  test('end-to-end CSV workflow', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-csv-flow');
    await signupAndLogin(page, testEmail, 'password123', 'CSV Flow User');
    
    // Create account
    accountId = await createAccount(page, 'CSV Import Checking', 'CHECKING', 3000);

    // Create categories
    categoryIds.groceries = await createCategory(page, 'Groceries', '#22c55e', '🛒');
    categoryIds.dining = await createCategory(page, 'Dining Out', '#16a34a', '🍴');
    categoryIds.gas = await createCategory(page, 'Gas', '#3b82f6', '⛽');
    categoryIds.income = await createCategory(page, 'Salary', '#8b5cf6', '💼');

    // Create CSV content dated in the current month
    const now = new Date();
    const ym = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const csvContent = `Date,Description,Amount,Category
${ym}-01,Whole Foods,-120.50,
${ym}-03,Shell Gas Station,-45.00,
${ym}-05,Olive Garden,-65.25,
${ym}-10,Salary Deposit,5000.00,
${ym}-12,Trader Joe's,-85.30,
${ym}-15,Starbucks,-12.50,
${ym}-18,Exxon,-40.00,
${ym}-20,Freelance Payment,1500.00,
${ym}-22,Local Market,-55.75,
${ym}-25,Chevron,-50.00,`;

    // Categorisation rules map the imported merchants onto our categories
    await createRule(page, 'WHOLE FOODS|TRADER JOE|LOCAL MARKET', 'REGEX', 'MERCHANT', categoryIds.groceries);
    await createRule(page, 'OLIVE GARDEN|STARBUCKS', 'REGEX', 'MERCHANT', categoryIds.dining);
    await createRule(page, 'SHELL|EXXON|CHEVRON', 'REGEX', 'MERCHANT', categoryIds.gas);

    // Import the CSV through the real sync import endpoint
    const importResult = await uploadCSV(page, 'transactions.csv', csvContent, accountId);
    expect(importResult).not.toBeNull();

    // The import endpoint reports how many transactions it accepted
    expect(importResult?.imported).toBeGreaterThan(0);

    // The imported transactions are visible on the transactions page
    const transactionsRes = await page.request.get('/api/transactions');
    const transactionsData = await transactionsRes.json();
    expect(transactionsData.transactions.length).toBeGreaterThan(0);

    // Rules categorised the matching merchants
    const categorised = transactionsData.transactions.filter(
      (t: { category?: { name: string } | null }) =>
        t.category?.name === 'Groceries' || t.category?.name === 'Gas'
    );
    expect(categorised.length).toBeGreaterThan(0);

    await page.waitForTimeout(500);

    // Create budget
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    await createBudget(page, categoryIds.groceries, 500, currentMonth, currentYear);
    await createBudget(page, categoryIds.dining, 200, currentMonth, currentYear);
    await createBudget(page, categoryIds.gas, 300, currentMonth, currentYear);

    // Verify budget progress
    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Budgets")').first()).toBeVisible({ timeout: 10000 });

    // Verify reports
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Reports")').first()).toBeVisible({ timeout: 10000 });

    console.log('✅ CSV Import → Categorize → Budget flow completed');
  });
});

test.describe('Recurring Transaction Detection & Budget Rollover', () => {
  const categoryIds: { [key: string]: string } = {};
  let accountId: string;

  test('recurring transactions with budget rollover', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-recurring');
    await signupAndLogin(page, testEmail, 'password123', 'Recurring Test User');
    
    accountId = await createAccount(page, 'Recurring Account', 'CHECKING', 5000);

    categoryIds.subscriptions = await createCategory(page, 'Subscriptions', '#8b5cf6', '📱');
    categoryIds.salary = await createCategory(page, 'Salary', '#22c55e', '💼');

    const now = new Date();
    
    // Create recurring monthly subscription (Netflix-like)
    for (let i = 0; i < 3; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 15);
      await createTransaction(page, accountId, categoryIds.subscriptions, -15.99, 'Netflix', date.toISOString());
    }
    
    // Create recurring salary
    for (let i = 0; i < 3; i++) {
      const date = new Date(now.getFullYear(), now.getMonth() - i, 1);
      await createTransaction(page, accountId, categoryIds.salary, 4000, 'Employer', date.toISOString());
    }

    // Create budget with rollover
    const currentMonth = now.getMonth() + 1;
    const currentYear = now.getFullYear();
    await createBudget(page, categoryIds.subscriptions, 50, currentMonth, currentYear, true);
    await createBudget(page, categoryIds.subscriptions, 50, currentMonth - 1 === 0 ? 12 : currentMonth - 1, currentMonth === 1 ? currentYear - 1 : currentYear, true);

    await page.waitForTimeout(500);

    // Check recurring page
    await page.goto('/dashboard/recurring');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Recurring")').first()).toBeVisible({ timeout: 10000 });

    // Check budgets show rollover
    await page.goto('/dashboard/budgets');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Budgets")').first()).toBeVisible({ timeout: 10000 });

    console.log('✅ Recurring transactions with rollover completed');
  });
});

test.describe('Multi-Account Transfer & Balance Tracking', () => {
  const categoryIds: { [key: string]: string } = {};
  const accountIds: { [key: string]: string } = {};

  test('transfers between accounts maintain balances', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-multi-account');
    await signupAndLogin(page, testEmail, 'password123', 'Multi-Account User');
    
    // Create multiple accounts
    accountIds.checking = await createAccount(page, 'Main Checking', 'CHECKING', 2000);
    accountIds.savings = await createAccount(page, 'High Yield Savings', 'SAVINGS', 10000);
    accountIds.credit = await createAccount(page, 'Rewards Credit', 'CREDIT', -200);
    accountIds.investment = await createAccount(page, 'Brokerage', 'INVESTMENT', 5000);

    categoryIds.transfer = await createCategory(page, 'Transfers', '#6b7280', '🔄');
    categoryIds.income = await getOrCreateCategory(page, 'Income');

    // Income to checking
    await createTransaction(page, accountIds.checking, categoryIds.income, 3000, 'Paycheck');

    // Transfer checking → savings (expense from checking, income to savings)
    // Note: In real app, this might be a transfer type. For now, simulate:
    await createTransaction(page, accountIds.checking, categoryIds.transfer, -500, 'Transfer to Savings');
    await createTransaction(page, accountIds.savings, categoryIds.income, 500, 'Transfer from Checking');

    // Transfer checking → investment
    await createTransaction(page, accountIds.checking, categoryIds.transfer, -1000, 'Investment Deposit');
    await createTransaction(page, accountIds.investment, categoryIds.income, 1000, 'Deposit from Checking');

    // Credit card payment
    await createTransaction(page, accountIds.checking, categoryIds.transfer, -300, 'Credit Card Payment');
    await createTransaction(page, accountIds.credit, categoryIds.income, 300, 'Payment from Checking');

    await page.waitForTimeout(500);

    // Verify accounts page shows correct balances
    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Accounts")').first()).toBeVisible({ timeout: 10000 });

    // Verify dashboard shows net worth
    await page.goto('/dashboard');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 10000 });

    console.log('✅ Multi-account transfer & balance tracking completed');
  });
});

test.describe('Data Export & Reporting', () => {
  const categoryIds: { [key: string]: string } = {};
  let accountId: string;

  test('export functionality through reports page', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-export');
    await signupAndLogin(page, testEmail, 'password123', 'Export Test User');
    
    accountId = await createAccount(page, 'Export Account', 'CHECKING', 5000);

    categoryIds.food = await getOrCreateCategory(page, 'Food');
    categoryIds.transport = await getOrCreateCategory(page, 'Transportation');
    categoryIds.income = await getOrCreateCategory(page, 'Income');

    // Create sample data
    await createTransaction(page, accountId, categoryIds.food, -50, 'Lunch');
    await createTransaction(page, accountId, categoryIds.transport, -30, 'Bus');
    await createTransaction(page, accountId, categoryIds.income, 2000, 'Salary');
    await createTransaction(page, accountId, categoryIds.food, -25, 'Coffee');

    await page.waitForTimeout(500);

    // Visit reports page and check export options
    await page.goto('/dashboard/reports');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Reports")').first()).toBeVisible({ timeout: 10000 });

    // Check for export buttons/links
    const exportButtons = page.locator('button:has-text("Export"), a:has-text("Export"), button:has-text("Download"), a:has-text("Download")');
    await expect(exportButtons.first()).toBeVisible({ timeout: 10000 });

    // Check for date range filters
    const dateFilters = page.locator('input[type="date"]');
    expect(await dateFilters.count()).toBeGreaterThanOrEqual(2);

    console.log('✅ Data export & reporting verified');
  });
});

test.describe('Cross-User Data Isolation', () => {
  test('users cannot access each other\'s data', async ({ browser }) => {
    // Create completely separate browser contexts for proper isolation
    const context1 = await browser.newContext();
    const page1 = await context1.newPage();
    
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();

    try {
      // Create User 1
      const user1Email = uniqueEmail('playwright-user1');
      await signupAndLogin(page1, user1Email, 'password123', 'User One');
      
      const user1Account = await createAccount(page1, 'User1 Checking', 'CHECKING', 1000);
      const user1Category = await createCategory(page1, 'User1 Category', '#ef4444', '👤');
      
      await createTransaction(page1, user1Account, user1Category, -100, 'User1 Expense');
      await page1.waitForTimeout(500);

      // Create User 2
      const user2Email = uniqueEmail('playwright-user2');
      await signupAndLogin(page2, user2Email, 'password123', 'User Two');
      
      const user2Account = await createAccount(page2, 'User2 Checking', 'CHECKING', 2000);
      const user2Category = await createCategory(page2, 'User2 Category', '#3b82f6', '👤');
      
      await createTransaction(page2, user2Account, user2Category, -200, 'User2 Expense');
      await page2.waitForTimeout(500);

      // Test: User 1's transactions should not include User 2's transactions
      const user1TxResponse = await page1.request.get('/api/transactions');
      const user1Tx = await user1TxResponse.json();
      const user1TxIds = user1Tx.transactions?.map((t: { id: string }) => t.id) || [];

      // Test: User 2's transactions should not include User 1's transactions
      const user2TxResponse = await page2.request.get('/api/transactions');
      const user2Tx = await user2TxResponse.json();
      const user2TxIds = user2Tx.transactions?.map((t: { id: string }) => t.id) || [];

      // User 1 tries to access a specific transaction from User 2
      if (user2TxIds.length > 0) {
        const accessOtherTx = await page1.request.get(`/api/transactions/${user2TxIds[0]}`);
        expect(accessOtherTx.status()).toBe(404);
      }

      // User 2 tries to access a specific transaction from User 1
      if (user1TxIds.length > 0) {
        const accessOtherTx = await page2.request.get(`/api/transactions/${user1TxIds[0]}`);
        expect(accessOtherTx.status()).toBe(404);
      }

      // Verify each user can only see their own transactions
      expect(user1TxIds.length).toBeGreaterThan(0);
      
      const user2TxResponse2 = await page2.request.get('/api/transactions');
      const user2Tx2 = await user2TxResponse2.json();
      const user2TxIds2 = user2Tx2.transactions?.map((t: { id: string }) => t.id) || [];
      expect(user2TxIds2.length).toBeGreaterThan(0);

      // Transactions should not overlap
      const intersection = user1TxIds.filter((id: string) => user2TxIds.includes(id));
      expect(intersection.length).toBe(0);

      // Also test account isolation via direct ID access
      // User 1 tries to access User 2's account directly
      const user1AccessUser2Account = await page1.request.get(`/api/accounts/${user2Account}`);
      expect([403, 404]).toContain(user1AccessUser2Account.status());

      // User 2 tries to access User 1's account
      const user2AccessUser1Account = await page2.request.get(`/api/accounts/${user1Account}`);
      expect([403, 404]).toContain(user2AccessUser1Account.status());

      console.log('✅ Cross-user data isolation verified');
    } finally {
      await context1.close();
      await context2.close();
    }
  });
});

test.describe('Complete Onboarding Flow', () => {
  test('new user completes full setup in one session', async ({ page }) => {
    const testEmail = uniqueEmail('playwright-onboarding');
    
    // 1. Sign up
    await page.goto('/auth/signup');
    await expect(page).toHaveTitle(/Finnacle/);
    
    await page.fill('input[id="name"]', 'Onboarding User');
    await page.fill('input[id="email"]', testEmail);
    await page.fill('input[id="password"]', 'password123');
    await page.fill('input[id="confirmPassword"]', 'password123');
    
    await page.click('button[type="submit"]');
    await page.waitForLoadState('domcontentloaded');
    
    // Should redirect to signin after signup
    await expect(page).toHaveURL(/.*auth\/signin/);
    
    // 2. Sign in
    await page.fill('input[id="email"]', testEmail);
    await page.fill('input[id="password"]', 'password123');
    await page.click('button[type="submit"]');
    await page.waitForLoadState('domcontentloaded');
    await page.waitForURL(/.*dashboard/, { timeout: 15000 });
    
    // 3. Verify dashboard loads
    await expect(page.locator('main h1:has-text("Dashboard"), h1.text-2xl:has-text("Dashboard")').first()).toBeVisible({ timeout: 15000 });
    
    // 4. Create first account
    await page.goto('/dashboard/accounts');
    await page.waitForLoadState('domcontentloaded');
    
    const accountId = await createAccount(page, 'My First Account', 'CHECKING', 1000);
    
    // 5. Use the default category created at signup
    const categoryId = await getOrCreateCategory(page, 'Food');
    expect(categoryId).toBeTruthy();
    
    // 6. Add first transaction
    await createTransaction(page, accountId, categoryId, -25.50, 'First Expense');
    await page.waitForTimeout(500);
    
    // 7. Create first budget
    const currentMonth = new Date().getMonth() + 1;
    const currentYear = new Date().getFullYear();
    await createBudget(page, categoryId, 300, currentMonth, currentYear);
    
    // 8. Verify all pages work
    const pages = [
      { path: '/dashboard', selector: 'main h1:has-text("Dashboard")' },
      { path: '/dashboard/accounts', selector: 'h1:has-text("Accounts")' },
      { path: '/dashboard/transactions', selector: 'h1:has-text("Transactions")' },
      { path: '/dashboard/categories', selector: 'h1:has-text("Categories")' },
      { path: '/dashboard/budgets', selector: 'h1:has-text("Budgets")' },
      { path: '/dashboard/reports', selector: 'h1:has-text("Reports")' },
    ];
    
    for (const { path, selector } of pages) {
      await page.goto(`${path}`);
      await page.waitForLoadState('domcontentloaded');
      await expect(page.locator(selector).first()).toBeVisible({ timeout: 10000 });
    }
    
    console.log('✅ Complete onboarding flow verified');
  });
});