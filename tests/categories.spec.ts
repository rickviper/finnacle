import { test, expect } from '@playwright/test';
import { createCategory, selectRadixOption, signupAndLogin, uniqueEmail } from './helpers';

test.describe('Category CRUD + Hierarchy', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-categories');
    await signupAndLogin(page, testEmail, 'password123', 'Test Categories User');
  });

  test('can create a category via API', async ({ page }) => {
    const categoryId = await createCategory(page, 'Test Category', '#3b82f6', '💰');
    expect(categoryId).toBeTruthy();

    // Verify via GET
    const getResponse = await page.request.get(`/api/categories/${categoryId}`);
    expect(getResponse.ok()).toBeTruthy();
    const data = await getResponse.json();
    expect(data.category.name).toBe('Test Category');
    expect(data.category.color).toBe('#3b82f6');
    expect(data.category.icon).toBe('💰');
    expect(data.category.parentId).toBeNull();
  });

  test('can create a category with custom color and icon', async ({ page }) => {
    const categoryId = await createCategory(page, 'Custom Category', '#ef4444', '🔥');
    expect(categoryId).toBeTruthy();

    const getResponse = await page.request.get(`/api/categories/${categoryId}`);
    const data = await getResponse.json();
    expect(data.category.color).toBe('#ef4444');
    expect(data.category.icon).toBe('🔥');
  });

  test('can create child category (hierarchy)', async ({ page }) => {
    // Create parent
    const parentId = await createCategory(page, 'Food & Dining', '#f59e0b', '🍽️');
    expect(parentId).toBeTruthy();

    // Create child
    const childId = await createCategory(page, 'Restaurants', '#f97316', '🍴', parentId);
    expect(childId).toBeTruthy();

    // Verify parent-child relationship
    const getResponse = await page.request.get(`/api/categories/${childId}`);
    const data = await getResponse.json();
    expect(data.category.parentId).toBe(parentId);
    expect(data.category.name).toBe('Restaurants');
  });

  test('can create multi-level hierarchy', async ({ page }) => {
    // Level 1: Food & Dining
    const foodId = await createCategory(page, 'Food & Dining', '#f59e0b', '🍽️');
    expect(foodId).toBeTruthy();

    // Level 2: Restaurants
    const restaurantsId = await createCategory(page, 'Restaurants', '#f97316', '🍴', foodId);
    expect(restaurantsId).toBeTruthy();

    // Level 3: Fast Food
    const fastFoodId = await createCategory(page, 'Fast Food', '#ef4444', '🍔', restaurantsId);
    expect(fastFoodId).toBeTruthy();

    // Verify hierarchy
    const fastFoodResponse = await page.request.get(`/api/categories/${fastFoodId}`);
    const fastFoodData = await fastFoodResponse.json();
    expect(fastFoodData.category.parentId).toBe(restaurantsId);

    const restaurantsResponse = await page.request.get(`/api/categories/${restaurantsId}`);
    const restaurantsData = await restaurantsResponse.json();
    expect(restaurantsData.category.parentId).toBe(foodId);
  });

  test('can list all categories', async ({ page }) => {
    await createCategory(page, 'Category A', '#3b82f6', '📁');
    await createCategory(page, 'Category B', '#22c55e', '📂');
    
    const response = await page.request.get('/api/categories');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    expect(data.categories).toBeDefined();
    expect(Array.isArray(data.categories)).toBe(true);
    expect(data.categories.length).toBeGreaterThanOrEqual(2);
  });

  test('can update a category', async ({ page }) => {
    const categoryId = await createCategory(page, 'Original Name', '#6366f1', '📁');
    expect(categoryId).toBeTruthy();

    const updateResponse = await page.request.put(`/api/categories/${categoryId}`, {
      data: {
        name: 'Updated Name',
        color: '#ef4444',
        icon: '🔥',
      },
    });
    expect(updateResponse.ok()).toBeTruthy();
    const updated = await updateResponse.json();
    expect(updated.category.name).toBe('Updated Name');
    expect(updated.category.color).toBe('#ef4444');
    expect(updated.category.icon).toBe('🔥');
  });

  test('can delete a category', async ({ page }) => {
    const categoryId = await createCategory(page, 'To Delete', '#6366f1', '🗑️');
    expect(categoryId).toBeTruthy();

    const deleteResponse = await page.request.delete(`/api/categories/${categoryId}`);
    expect(deleteResponse.ok()).toBeTruthy();
    const deleteData = await deleteResponse.json();
    expect(deleteData.success).toBe(true);

    // Verify it's deleted
    const getResponse = await page.request.get(`/api/categories/${categoryId}`);
    expect(getResponse.status()).toBe(404);
  });

  test('validates category creation input', async ({ page }) => {
    // Test missing name
    const response1 = await page.request.post('/api/categories', {
      data: { color: '#3b82f6', icon: '📁' },
    });
    expect(response1.status()).toBe(400);

    // Test invalid color format
    const response2 = await page.request.post('/api/categories', {
      data: { name: 'Test', color: 'invalid-color', icon: '📁' },
    });
    expect(response2.status()).toBe(400);

    // Test duplicate name (should fail)
    await createCategory(page, 'Duplicate Category', '#3b82f6', '📁');
    const response3 = await page.request.post('/api/categories', {
      data: { name: 'Duplicate Category', color: '#22c55e', icon: '📂' },
    });
    expect(response3.status()).toBe(400);
  });

  test('enforces user isolation for categories', async ({ page, browser }) => {
    const categoryId = await createCategory(page, 'Isolation Test', '#f97316', '🔒');
    expect(categoryId).toBeTruthy();

    // Create second user in a separate context so the session cookie is isolated
    const context2 = await browser.newContext();
    const page2 = await context2.newPage();
    await signupAndLogin(page2, uniqueEmail('playwright-categories-other'), 'password123', 'Other User');

    // Try to access first user's category - should get 404
    const getResponse = await page2.request.get(`/api/categories/${categoryId}`);
    expect(getResponse.status()).toBe(404);

    // Try to update - should get 404
    const updateResponse = await page2.request.put(`/api/categories/${categoryId}`, {
      data: { name: 'HACKED' },
    });
    expect(updateResponse.status()).toBe(404);

    // Try to delete - should get 404
    const deleteResponse = await page2.request.delete(`/api/categories/${categoryId}`);
    expect(deleteResponse.status()).toBe(404);

    await context2.close();
  });

  test('default categories are created on signup', async ({ page }) => {
    const response = await page.request.get('/api/categories');
    expect(response.ok()).toBeTruthy();
    const data = await response.json();
    
    // Should have default categories
    expect(data.categories.length).toBeGreaterThan(0);
    const defaultCategories = data.categories.filter((c: { isDefault: boolean }) => c.isDefault);
    expect(defaultCategories.length).toBeGreaterThan(0);
  });
});

test.describe('Categories Page UI', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-categories-ui');
    await signupAndLogin(page, testEmail, 'password123', 'Test Categories UI User');
  });

  test('categories page loads with hierarchical tree', async ({ page }) => {
    await page.goto('/dashboard/categories');
    await expect(page).toHaveURL(/.*dashboard\/categories/);
    
    // Check for category tree/table - use heading specifically
    await expect(page.locator('h1:has-text("Categories")')).toBeVisible({ timeout: 10000 });
  });

  test('can create category via UI', async ({ page }) => {
    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');

    await expect(page.locator('[data-testid="add-category-button"]')).toBeVisible({ timeout: 10000 });
    await page.click('[data-testid="add-category-button"]');
    await page.waitForSelector('[data-testid="category-form"]', { state: 'visible', timeout: 10000 });

    const name = `UI Category ${Date.now()}`;
    await page.fill('[data-testid="category-name-input"]', name);
    await page.fill('[data-testid="category-icon-input"]', 'ShoppingCart');
    await page.click('[data-testid="category-submit-button"]');

    // The dialog closes on success
    await page.waitForSelector('[data-testid="category-form"]', { state: 'hidden', timeout: 15000 });

    // The new category shows up in the hierarchy
    await expect(page.locator(`text="${name}"`).first()).toBeVisible({ timeout: 15000 });

    // And it was persisted
    const res = await page.request.get('/api/categories');
    const data = await res.json();
    expect(data.categories.some((c: { name: string }) => c.name === name)).toBe(true);
  });

  test('can create child category via UI', async ({ page }) => {
    // Seed a parent category to nest under
    const parentName = `Parent ${Date.now()}`;
    const parentRes = await page.request.post('/api/categories', {
      data: { name: parentName, color: '#3b82f6', icon: 'Folder' },
    });
    expect(parentRes.ok()).toBeTruthy();
    const parentId = (await parentRes.json()).category.id;

    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');

    await page.click('[data-testid="add-category-button"]');
    await page.waitForSelector('[data-testid="category-form"]', { state: 'visible', timeout: 10000 });

    const childName = `Child ${Date.now()}`;
    await page.fill('[data-testid="category-name-input"]', childName);

    // Pick the parent from the Radix select
    await selectRadixOption(page, 'parent-category-select', parentName);

    await page.click('[data-testid="category-submit-button"]');
    await page.waitForSelector('[data-testid="category-form"]', { state: 'hidden', timeout: 15000 });

    // The child row is rendered indented under the parent row
    const childRow = page.locator('[data-testid^="category-name-"]', { hasText: childName });
    await expect(childRow.first()).toBeVisible({ timeout: 15000 });

    // It must appear exactly once, nested under its parent
    await expect(childRow).toHaveCount(1);

    // And the API records the parent link
    const res = await page.request.get('/api/categories');
    const data = await res.json();
    const child = data.categories.find((c: { name: string }) => c.name === childName);
    expect(child).toBeTruthy();
    expect(child.parentId).toBe(parentId);
  });
});
test.describe('Subcategory editing safety', () => {
  test.beforeEach(async ({ page }) => {
    const testEmail = uniqueEmail('playwright-subcat');
    await signupAndLogin(page, testEmail, 'password123', 'Subcategory User');
  });

  test('editing a child category leaves its parent untouched', async ({ page }) => {
    const parentId = await createCategory(page, 'Hierarchy Parent', '#f59e0b');
    const childId = await createCategory(page, 'Hierarchy Child', '#f97316', '🍴', parentId);

    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Categories")')).toBeVisible({ timeout: 15000 });

    // Click Edit on the child row (children render expanded by default).
    await page.click(`[data-testid="edit-category-${childId}"]`);
    await page.waitForSelector('[data-testid="category-form"]', { state: 'visible', timeout: 10000 });

    // The dialog must be editing the child, not the parent.
    await expect(page.locator('[data-testid="category-name-input"]')).toHaveValue('Hierarchy Child');

    await page.fill('[data-testid="category-name-input"]', 'Hierarchy Child Renamed');
    await page.click('[data-testid="category-submit-button"]');
    await page.waitForSelector('[data-testid="category-form"]', { state: 'hidden', timeout: 15000 });

    const res = await page.request.get('/api/categories');
    const data = await res.json();
    const parent = data.categories.find((c: { id: string }) => c.id === parentId);
    const child = data.categories.find((c: { id: string }) => c.id === childId);

    expect(child.name).toBe('Hierarchy Child Renamed');
    // The parent keeps its name and still owns the child.
    expect(parent.name).toBe('Hierarchy Parent');
    expect(child.parentId).toBe(parentId);
    expect(parent.children.some((c: { id: string }) => c.id === childId)).toBe(true);
  });

  test('deleting a child category does not delete the parent', async ({ page }) => {
    const parentId = await createCategory(page, 'Delete Parent', '#0ea5e9');
    const childId = await createCategory(page, 'Delete Child', '#6366f1', '🍴', parentId);

    await page.goto('/dashboard/categories');
    await page.waitForLoadState('domcontentloaded');
    await expect(page.locator('h1:has-text("Categories")')).toBeVisible({ timeout: 15000 });

    page.once('dialog', (d) => d.accept());
    await page.click(`[data-testid="delete-category-${childId}"]`);

    // Wait until the child is actually gone - the parent row is visible the
    // whole time, so it cannot serve as the completion signal.
    await expect(page.locator(`[data-testid="category-row-${childId}"]`)).toBeHidden({
      timeout: 15000,
    });

    // The parent survives.
    await expect(page.locator(`[data-testid="category-row-${parentId}"]`)).toBeVisible({ timeout: 15000 });

    const res = await page.request.get('/api/categories');
    const data = await res.json();
    expect(data.categories.find((c: { id: string }) => c.id === parentId)).toBeTruthy();
    expect(data.categories.find((c: { id: string }) => c.id === childId)).toBeUndefined();
  });
});
