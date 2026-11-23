import { test, expect } from '@playwright/test';
import {
  createCategory,
  selectRadixOption,
  signupAndLogin,
  uniqueEmail,
} from './helpers';

test.describe('Categorization rules page', () => {
  test.beforeEach(async ({ page }) => {
    await signupAndLogin(
      page,
      uniqueEmail('playwright-rules-ui'),
      'password123',
      'Rules UI User'
    );
  });

  test('creates, edits, pauses and deletes a rule', async ({ page }) => {
    const categoryId = await createCategory(page, 'Rule Target', '#22c55e');
    expect(categoryId).toBeTruthy();

    await page.goto('/dashboard/rules');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('h1:has-text("Categorization Rules")')).toBeVisible({
      timeout: 15000,
    });

    // Create a rule
    await page.locator('button:has-text("New Rule")').first().click();
    await page.waitForSelector('[data-testid="rule-form"]', {
      state: 'visible',
      timeout: 10000,
    });

    await page.fill('[data-testid="rule-pattern-input"]', 'COFFEE');
    await selectRadixOption(page, 'rule-match-type-select', 'Contains');
    await selectRadixOption(page, 'rule-category-select', 'Rule Target');
    await page.click('[data-testid="rule-submit-button"]');

    await page.waitForSelector('[data-testid="rule-form"]', {
      state: 'hidden',
      timeout: 15000,
    });

    // It shows up in the list
    await expect(page.locator('text=COFFEE').first()).toBeVisible({ timeout: 10000 });

    // And it was persisted
    const res = await page.request.get('/api/rules');
    const data = await res.json();
    expect(data.rules).toHaveLength(1);
    expect(data.rules[0].pattern).toBe('COFFEE');
    expect(data.rules[0].category.name).toBe('Rule Target');

    const ruleId = data.rules[0].id;

    // Pause it
    await page.click(`[data-testid="toggle-rule-${ruleId}"]`);
    await expect(page.locator('text=Paused').first()).toBeVisible({ timeout: 10000 });

    const afterToggle = await page.request.get('/api/rules');
    const toggled = await afterToggle.json();
    expect(toggled.rules[0].isActive).toBe(false);

    // Edit it
    await page.click(`[data-testid="edit-rule-${ruleId}"]`);
    await page.waitForSelector('[data-testid="rule-form"]', {
      state: 'visible',
      timeout: 10000,
    });
    await page.fill('[data-testid="rule-pattern-input"]', 'ESPRESSO');
    await page.click('[data-testid="rule-submit-button"]');
    await page.waitForSelector('[data-testid="rule-form"]', {
      state: 'hidden',
      timeout: 15000,
    });

    const afterEdit = await page.request.get('/api/rules');
    const edited = await afterEdit.json();
    expect(edited.rules[0].pattern).toBe('ESPRESSO');

    // Delete it
    page.once('dialog', (d) => d.accept());
    await page.click(`[data-testid="delete-rule-${ruleId}"]`);
    await expect(page.locator('text=No rules yet')).toBeVisible({ timeout: 10000 });

    const afterDelete = await page.request.get('/api/rules');
    const deleted = await afterDelete.json();
    expect(deleted.rules).toHaveLength(0);
  });

  test('a rule actually categorises an imported transaction', async ({ page }) => {
    const categoryId = await createCategory(page, 'Auto Tagged', '#8b5cf6');
    expect(categoryId).toBeTruthy();

    // A rule that tags any transaction mentioning "BISTRO"
    const ruleRes = await page.request.post('/api/rules', {
      data: {
        pattern: 'BISTRO',
        matchType: 'CONTAINS',
        field: 'MERCHANT',
        categoryId,
        priority: 10,
      },
    });
    expect(ruleRes.ok()).toBeTruthy();

    // Import a CSV containing a matching merchant
    const accountRes = await page.request.post('/api/accounts', {
      data: { name: 'Rule Account', type: 'CHECKING', balance: 0 },
    });
    const accountId = (await accountRes.json()).account.id;

    const csv = [
      'Date,Description,Amount,Category',
      `${new Date().toISOString().slice(0, 10)},BISTRO CAFE,-12.50,`,
    ].join('\n');

    const importRes = await page.request.post(
      '/api/sync/import',
      {
        multipart: {
          file: {
            name: 'rules.csv',
            mimeType: 'text/csv',
            buffer: Buffer.from(csv),
          },
          accountId,
        },
      }
    );
    expect(importRes.ok()).toBeTruthy();

    // The rule should have categorised it
    const txRes = await page.request.get(
      '/api/transactions?search=BISTRO'
    );
    const txData = await txRes.json();
    expect(txData.transactions).toHaveLength(1);
    expect(txData.transactions[0].category.id).toBe(categoryId);
  });
});
