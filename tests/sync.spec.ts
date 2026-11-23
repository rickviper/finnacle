import { test, expect } from '@playwright/test';
import { uniqueEmail, signupAndLogin } from './helpers';
import * as fs from 'fs';
import * as path from 'path';

test.describe('CSV Import', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-sync');
    await signupAndLogin(page, testEmail, 'password123', 'Test Playwright');
  });

  test('sync page loads', async ({ page }) => {
    await page.goto('/dashboard/sync');
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
    
    // Page should load - either shows account selector or "No accounts found" message
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
  });

  test('can create account then upload and preview CSV file', async ({ page }) => {
    // Mock the sync API to return test accounts so the upload zone renders
    await page.route('**/api/sync/status', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accounts: [
            { id: 'test-account-1', name: 'Test Checking', type: 'Checking', lastSync: null, transactionCount: 0, lastImport: null }
          ]
        })
      });
    });

    await page.goto('/dashboard/sync');
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
    
    // Wait for the page to fully load and fetch accounts
    await page.waitForTimeout(2000);
    
    // Wait for upload zone to appear
    const uploadZone = page.locator('.border-dashed[role="button"]').first();
    await expect(uploadZone).toBeAttached({ timeout: 15000 });
    await expect(uploadZone).toBeVisible({ timeout: 15000 });
    
    // Create a test CSV file
    const tempFile = path.join(__dirname, 'test-import.csv');
    fs.writeFileSync(tempFile, `Date,Description,Amount,Category
2024-01-15,Test Merchant 1,-50.00,Food
2024-01-14,Test Merchant 2,-25.50,Transportation
2024-01-13,Test Merchant 3,-100.00,Shopping`);
    
    // Use file chooser to handle the file upload
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      uploadZone.click()
    ]);
    
    await fileChooser.setFiles(tempFile);
    
    // Check preview appears
    await expect(page.locator('text=Preview')).toBeVisible({ timeout: 10000 });
    // The preview table is collapsed by default - click the expand button (ChevronDown icon next to Preview heading)
    const previewHeading = page.locator('h4:has-text("Preview")');
    await expect(previewHeading).toBeVisible({ timeout: 5000 });
    const expandButton = previewHeading.locator('..').locator('button').first();
    await expect(expandButton).toBeVisible({ timeout: 5000 });
    await expandButton.click();
    await page.waitForTimeout(500);
    // The preview table renders data in td elements - use specific selector
    await expect(page.locator('td:has-text("Test Merchant 1")')).toBeVisible();
    await expect(page.locator('td:has-text("-50.00")')).toBeVisible();
    
    // Clean up
    fs.unlinkSync(path.join(__dirname, 'test-import.csv'));
  });

  test('can remove uploaded file', async ({ page }) => {
    // Mock the sync API to return test accounts
    await page.route('**/api/sync/status', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accounts: [
            { id: 'test-account-1', name: 'Test Checking', type: 'Checking', lastSync: null, transactionCount: 0, lastImport: null }
          ]
        })
      });
    });

    await page.goto('/dashboard/sync');
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
    
    // Wait for the page to fully load and fetch accounts
    await page.waitForTimeout(2000);
    
    // Wait for upload zone to be ready
    const uploadZone = page.locator('.border-dashed[role="button"]').first();
    await expect(uploadZone).toBeAttached({ timeout: 15000 });
    await expect(uploadZone).toBeVisible({ timeout: 15000 });
    
    const csvContent = `Date,Description,Amount,Category
2024-01-15,Test Merchant 1,-50.00,Food`;
    
    const tempFile = path.join(__dirname, 'test-import-2.csv');
    fs.writeFileSync(tempFile, csvContent);
    
    // Use file chooser to handle the file upload
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      uploadZone.click()
    ]);
    
    await fileChooser.setFiles(tempFile);
    
    // Wait for preview
    await expect(page.locator('text=Preview')).toBeVisible({ timeout: 10000 });
    
    // Click remove button (trash icon)
    await page.click('button:has(svg.lucide-trash-2)');
    
    // File should be removed
    await expect(page.locator('text=Preview')).not.toBeVisible({ timeout: 5000 });
    
    fs.unlinkSync(path.join(__dirname, 'test-import-2.csv'));
  });

  test('rejects non-CSV files', async ({ page }) => {
    // Mock the sync API to return test accounts
    await page.route('**/api/sync/status', async route => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          accounts: [
            { id: 'test-account-1', name: 'Test Checking', type: 'Checking', lastSync: null, transactionCount: 0, lastImport: null }
          ]
        })
      });
    });

    await page.goto('/dashboard/sync');
    await expect(page.locator('main h1:has-text("CSV Import")')).toBeVisible();
    
    // Wait for the page to fully load and fetch accounts
    await page.waitForTimeout(2000);
    
    // Wait for upload zone to be ready
    const uploadZone = page.locator('.border-dashed[role="button"]').first();
    await expect(uploadZone).toBeAttached({ timeout: 15000 });
    await expect(uploadZone).toBeVisible({ timeout: 15000 });
    
    // Create a text file
    const tempFile = path.join(__dirname, 'test-import.txt');
    fs.writeFileSync(tempFile, 'This is not a CSV');
    
    // Use file chooser to handle the file upload
    const [fileChooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      uploadZone.click()
    ]);
    
    await fileChooser.setFiles(tempFile);
    
    // Should show error toast
    await expect(page.locator('[role="alert"]')).toBeVisible({ timeout: 5000 });
    
    fs.unlinkSync(tempFile);
  });
});