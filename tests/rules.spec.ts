import { test, expect } from '@playwright/test';
import { createAccount, createCategory, createRule, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Categorization Rules CRUD', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-rules');
    await signupAndLogin(page, testEmail, 'password123', 'Test Rules User');
  });

  test('can create a categorization rule', async ({ page }) => {
    // Create a category via API
    const categoryId = await createCategory(page, 'Test Category for Rules', '#3b82f6');
    expect(categoryId).toBeTruthy();

    // Create a rule via API
    const response = await page.request.post('/api/rules', {
      data: {
        pattern: 'STARBUCKS',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 10,
        isActive: true,
      },
    });
    
    expect(response.ok()).toBeTruthy();
    const ruleData = await response.json();
    expect(ruleData.rule).toBeDefined();
    expect(ruleData.rule.pattern).toBe('STARBUCKS');
    expect(ruleData.rule.matchType).toBe('CONTAINS');
    expect(ruleData.rule.field).toBe('MERCHANT');
    expect(ruleData.rule.priority).toBe(10);
    expect(ruleData.rule.isActive).toBe(true);
    expect(ruleData.rule.category.name).toBe('Test Category for Rules');
  });

  test('can list categorization rules', async ({ page }) => {
    // Create a category
    const categoryId = await createCategory(page, 'Test Category for Rules List', '#22c55e');
    expect(categoryId).toBeTruthy();

    // Create a rule
    const createResponse = await page.request.post('/api/rules', {
      data: {
        pattern: 'UBER',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 5,
        isActive: true,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    
    // List rules
    const listResponse = await page.request.get('/api/rules');
    expect(listResponse.ok()).toBeTruthy();
    const listData = await listResponse.json();
    expect(listData.rules).toBeDefined();
    expect(Array.isArray(listData.rules)).toBe(true);
    expect(listData.rules.length).toBeGreaterThan(0);
    
    const uberRule = listData.rules.find((r: { pattern: string }) => r.pattern === 'UBER');
    expect(uberRule).toBeDefined();
    expect(uberRule.pattern).toBe('UBER');
    expect(uberRule.matchType).toBe('CONTAINS');
  });

  test('can update a categorization rule', async ({ page }) => {
    // Create a category
    const categoryId = await createCategory(page, 'Test Category for Rules Update', '#ef4444');
    expect(categoryId).toBeTruthy();

    // Create a rule to update
    const createResponse = await page.request.post('/api/rules', {
      data: {
        pattern: 'NETFLIX',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 1,
        isActive: true,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const ruleId = created.rule.id;
    
    // Update the rule
    const updateResponse = await page.request.put(`/api/rules/${ruleId}`, {
      data: {
        pattern: 'NETFLIX.COM',
        matchType: 'EXACT',
        priority: 20,
        isActive: false,
      },
    });
    
    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.rule.pattern).toBe('NETFLIX.COM');
    expect(updated.rule.matchType).toBe('EXACT');
    expect(updated.rule.priority).toBe(20);
    expect(updated.rule.isActive).toBe(false);
  });

  test('can delete a categorization rule', async ({ page }) => {
    // Create a category
    const categoryId = await createCategory(page, 'Test Category for Rules Delete', '#a855f7');
    expect(categoryId).toBeTruthy();
    
    // Create a rule to delete
    const createResponse = await page.request.post('/api/rules', {
      data: {
        pattern: 'SPOTIFY',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 1,
        isActive: true,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const ruleId = created.rule.id;
    
    // Delete the rule
    const deleteResponse = await page.request.delete(`/api/rules/${ruleId}`);
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteData = await deleteResponse.json();
    expect(deleteData.success).toBe(true);
    
    // Verify it's deleted
    const getResponse = await page.request.get(`/api/rules/${ruleId}`);
    expect(getResponse.status()).toBe(404);
  });

  test('validates rule creation input', async ({ page }) => {
    // Test missing pattern
    const response1 = await page.request.post('/api/rules', {
      data: {
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId: 'invalid-id',
      },
    });
    expect(response1.status()).toBe(400);
    
    // Test invalid matchType
    const response2 = await page.request.post('/api/rules', {
      data: {
        pattern: 'TEST',
        matchType: 'INVALID',
        field: 'MERCHANT',
        categoryId: 'invalid-id',
      },
    });
    expect(response2.status()).toBe(400);
    
    // Test invalid field
    const response3 = await page.request.post('/api/rules', {
      data: {
        pattern: 'TEST',
        matchType: 'CONTAINS',
        field: 'INVALID',
        categoryId: 'invalid-id',
      },
    });
    expect(response3.status()).toBe(400);
  });

  test('enforces user isolation for rules', async ({ page, browser }) => {
    // Create a category
    const categoryId = await createCategory(page, 'Test Category for Isolation', '#f97316');
    expect(categoryId).toBeTruthy();
    
    // Create a rule as the current user
    const createResponse = await page.request.post('/api/rules', {
      data: {
        pattern: 'ISOLATION_TEST',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 1,
        isActive: true,
      },
    });
    expect(createResponse.ok()).toBeTruthy();
    const created = await createResponse.json();
    const ruleId = created.rule.id;
    
    // Create a second user in a separate context so the session cookie is isolated
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await signupAndLogin(page2, uniqueEmail('playwright-rules-other'), 'password123', 'Other User');

    // Try to access the first user's rule - should get 404
    const getResponse = await page2.request.get(`/api/rules/${ruleId}`);
    expect(getResponse.status()).toBe(404);

    // Try to update the first user's rule - should get 404
    const updateResponse = await page2.request.put(`/api/rules/${ruleId}`, {
      data: { pattern: 'HACKED' },
    });
    expect(updateResponse.status()).toBe(404);

    // Try to delete the first user's rule - should get 404
    const deleteResponse = await page2.request.delete(`/api/rules/${ruleId}`);
    expect(deleteResponse.status()).toBe(404);

    await context2.close();
  });

  test('applies rules to new transactions without overriding an explicit category', async ({
    page,
  }) => {
    const automaticId = await createCategory(page, 'Automatic Merchant Category');
    const explicitId = await createCategory(page, 'Explicit Merchant Category');
    const accountId = await createAccount(page, 'Rule Creation Account', 'CHECKING', 0);
    await createRule(page, 'AUTOSHOP', 'CONTAINS', 'MERCHANT', automaticId);

    const automatic = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -10,
        date: new Date().toISOString(),
        merchant: 'AutoShop Center',
      },
    });
    expect(automatic.ok()).toBeTruthy();
    expect((await automatic.json()).transaction.category?.id).toBe(automaticId);

    const explicit = await page.request.post('/api/transactions', {
      data: {
        accountId,
        amount: -10,
        date: new Date().toISOString(),
        merchant: 'AutoShop Center',
        categoryId: explicitId,
      },
    });
    expect(explicit.ok()).toBeTruthy();
    expect((await explicit.json()).transaction.category?.id).toBe(explicitId);
  });
});