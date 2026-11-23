import { expect, Page } from '@playwright/test';
import crypto from 'node:crypto';

/**
 * All helper navigation and API calls use RELATIVE URLs so they resolve
 * against Playwright's `baseURL` (see playwright.config.ts) - the single
 * source of truth for the host. Mixing an absolute helper URL with the
 * config's baseURL would put the session cookie on one host and the API
 * calls on another, silently un-authenticating every request.
 */
const API = '/api';


/**
 * Build a collision-free email address.
 *
 * `Date.now()` alone is not enough: Playwright runs specs in parallel workers,
 * so several tests can share the same millisecond and hit the unique
 * constraint on User.email. The random suffix disambiguates them.
 */
export function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 9)}@example.com`;
}

/**
 * Sign the current user out and drop the session cookies.
 *
 * The auth pages redirect signed-in users to the dashboard, so a test that
 * needs to reach `/auth/signup` or `/auth/signin` has to sign out first.
 *
 * Clearing the cookies alone is not enough: NextAuth re-issues the session
 * cookie from `/api/auth/session`, so a response that was still in flight
 * when the cookies were cleared can put the session back (and the next
 * signup would then run as the previous user). Leaving the app first aborts
 * those requests, and the loop confirms the server agrees the visitor is
 * anonymous before the test continues.
 */
export async function signOut(page: Page) {
  await page.goto('about:blank');
  await page.context().clearCookies();

  for (let attempt = 0; attempt < 5; attempt++) {
    const res = await page.request.get('/api/auth/session');
    const body = (await res.json().catch(() => null)) as { user?: unknown } | null;
    if (!body?.user) return;
    await page.context().clearCookies();
  }
}

/**
 * Sign up a fresh user and land on the dashboard.
 */
export async function signupAndLogin(
  page: Page,
  email: string,
  password: string,
  name: string
) {
  // A previous test in the same worker may have left a session behind.
  await signOut(page);

  await page.goto('/auth/signup');
  await expect(page).toHaveTitle(/Finnacle/);

  await page.fill('input[id="name"]', name);
  await page.fill('input[id="email"]', email);
  await page.fill('input[id="password"]', password);
  await page.fill('input[id="confirmPassword"]', password);

  await page.click('button[type="submit"]');

  // The register call is asynchronous: the app only navigates once it has
  // completed - either straight to the dashboard or to the sign-in page
  // with ?registered=true. Waiting for that navigation (instead of
  // networkidle, which AGENTS.md calls unreliable) guarantees the user
  // exists before the sign-in below runs.
  await page.waitForURL(/auth\/signin\?registered=true|\/dashboard/, { timeout: 30000 });

  // Signup redirects to signin with ?registered=true
  if (!page.url().includes('dashboard')) {
    await page.goto('/auth/signin');
    await page.waitForSelector('input[id="email"]', { timeout: 15000 });
    await page.fill('input[id="email"]', email);
    await page.fill('input[id="password"]', password);
    await page.click('button[type="submit"]');
  }

  await expect(page).toHaveURL(/.*dashboard/, { timeout: 30000 });
}

/**
 * Interact with a Radix UI Select (not a native <select>).
 * Opens the trigger, then picks the option matching the given accessible name.
 */
export async function selectRadixOption(
  page: Page,
  triggerTestId: string,
  optionName: string | RegExp
) {
  const trigger = page.locator(`[data-testid="${triggerTestId}"]`);
  await expect(trigger).toBeVisible({ timeout: 15000 });
  await trigger.click();

  // Radix renders the listbox in a portal
  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible({ timeout: 10000 });

  const option = listbox.getByRole('option', { name: optionName });
  await expect(option).toBeVisible({ timeout: 10000 });
  await option.click();

  // Radix closes the listbox after selection
  await expect(listbox).toBeHidden({ timeout: 10000 });
}

/**
 * Pick the option at a given index (0-based) from a Radix UI Select.
 */
export async function selectRadixOptionByIndex(
  page: Page,
  triggerTestId: string,
  index: number
) {
  const trigger = page.locator(`[data-testid="${triggerTestId}"]`);
  await expect(trigger).toBeVisible({ timeout: 15000 });
  await trigger.click();

  const listbox = page.getByRole('listbox');
  await expect(listbox).toBeVisible({ timeout: 10000 });

  const option = listbox.getByRole('option').nth(index);
  await expect(option).toBeVisible({ timeout: 10000 });
  await option.click();

  await expect(listbox).toBeHidden({ timeout: 10000 });
}

/**
 * Create a category for the signed-in user.
 */
export async function createCategory(
  page: Page,
  name: string,
  color = '#6366f1',
  icon = '📁',
  parentId?: string | null
): Promise<string> {
  const response = await page.request.post(`${API}/categories`, {
    data: { name, color, icon, parentId: parentId ?? null },
  });
  if (!response.ok()) {
    throw new Error(
      `Failed to create category "${name}": ${response.status()} ${await response.text()}`
    );
  }
  const data = await response.json();
  if (!data.category?.id) throw new Error('Category response did not include an id');
  return data.category.id;
}

/**
 * Look up an existing category by name (e.g. one of the defaults created
 * at signup).
 */
export async function findCategoryByName(
  page: Page,
  name: string
): Promise<string | null> {
  const response = await page.request.get(`${API}/categories`);
  if (!response.ok()) {
    throw new Error(`Failed to list categories: ${response.status()} ${await response.text()}`);
  }
  const data = await response.json();
  const match = data.categories?.find((c: { name: string }) => c.name === name);
  return match?.id ?? null;
}

/**
 * Return the existing category with this name, creating it if needed.
 *
 * Signup seeds a set of default categories, so a test that wants a category
 * called "Housing" must reuse the default rather than fail on a duplicate.
 */
export async function getOrCreateCategory(
  page: Page,
  name: string,
  color = '#6366f1',
  icon = '📁'
): Promise<string> {
  const existing = await findCategoryByName(page, name);
  if (existing) return existing;
  return createCategory(page, name, color, icon);
}

/**
 * Create a bank account for the signed-in user.
 *
 * The account always uses the user's ledger currency, so no currency is sent.
 */
export async function createAccount(
  page: Page,
  name: string,
  type = 'CHECKING',
  balance = 1000
): Promise<string> {
  const response = await page.request.post(`${API}/accounts`, {
    data: { name, type, balance },
  });
  if (!response.ok()) {
    throw new Error(
      `Failed to create account "${name}": ${response.status()} ${await response.text()}`
    );
  }
  const data = await response.json();
  if (!data.account?.id) throw new Error('Account response did not include an id');
  return data.account.id;
}

/**
 * Create a transaction for the signed-in user.
 */
export async function createTransaction(
  page: Page,
  accountId: string,
  categoryId: string | null,
  amount: number,
  merchant: string,
  date = new Date().toISOString(),
  pending = false
): Promise<boolean> {
  const response = await page.request.post(`${API}/transactions`, {
    data: { accountId, amount, date, categoryId, merchant, pending },
  });
  return response.ok();
}

/**
 * Create a transfer between two of the signed-in user's accounts.
 */
export async function createTransfer(
  page: Page,
  fromAccountId: string,
  toAccountId: string,
  amount: number,
  date = new Date().toISOString()
): Promise<boolean> {
  const response = await page.request.post(`${API}/transfers`, {
    data: { fromAccountId, toAccountId, amount, date },
  });
  return response.ok();
}

/**
 * Create a monthly budget for the signed-in user.
 */
export async function createBudget(
  page: Page,
  categoryId: string,
  amount: number,
  month: number,
  year: number,
  rollover = false
): Promise<string> {
  const response = await page.request.post(`${API}/budgets`, {
    data: { categoryId, amount, month, year, rollover },
  });
  if (!response.ok()) {
    throw new Error(
      `Failed to create budget: ${response.status()} ${await response.text()}`
    );
  }
  const data = await response.json();
  if (!data.budget?.id) throw new Error('Budget response did not include an id');
  return data.budget.id;
}

/**
 * Create a categorisation rule for the signed-in user.
 */
export async function createRule(
  page: Page,
  pattern: string,
  matchType: 'CONTAINS' | 'EXACT' | 'REGEX',
  field: 'MERCHANT' | 'NOTES',
  categoryId: string,
  priority = 10
): Promise<string> {
  const response = await page.request.post(`${API}/rules`, {
    data: { pattern, matchType, field, categoryId, priority, isActive: true },
  });
  if (!response.ok()) {
    throw new Error(
      `Failed to create rule "${pattern}": ${response.status()} ${await response.text()}`
    );
  }
  const data = await response.json();
  if (!data.rule?.id) throw new Error('Rule response did not include an id');
  return data.rule.id;
}

/**
 * Create a recurring schedule for the signed-in user.
 *
 * `nextDate` is the first occurrence. Leave it out to let the API derive it
 * from the start date.
 */
export async function createRecurringRule(
  page: Page,
  pattern: string,
  categoryId: string,
  accountId: string,
  amount: number,
  frequency: 'WEEKLY' | 'MONTHLY' | 'QUARTERLY' | 'YEARLY',
  nextDate?: string
): Promise<string> {
  const response = await page.request.post(`${API}/rules`, {
    data: {
      pattern,
      matchType: 'CONTAINS',
      field: 'MERCHANT',
      categoryId,
      accountId,
      priority: 10,
      isActive: true,
      isRecurring: true,
      frequency,
      amount,
      nextDate: nextDate ?? null,
    },
  });
  if (!response.ok()) {
    throw new Error(
      `Failed to create recurring rule "${pattern}": ${response.status()} ${await response.text()}`
    );
  }
  const data = await response.json();
  if (!data.rule?.id) throw new Error('Recurring rule response did not include an id');
  return data.rule.id;
}

/**
 * Generate a valid TOTP code from a base32 secret (RFC 6238, SHA-1, 6 digits,
 * 30s period - the same parameters the server's `lib/totp.ts` uses).
 */
export function generateTotpCode(secret: string, timestamp = Date.now()): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = secret.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index === -1) throw new Error(`Invalid base32 character: ${char}`);
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  const counter = Math.floor(timestamp / 1000 / 30);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const digest = crypto.createHmac('sha1', Buffer.from(bytes)).update(counterBuffer).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return String(binary % 10 ** 6).padStart(6, '0');
}

/**
 * Upload a CSV file through the bank sync import endpoint.
 */
export async function uploadCSV(
  page: Page,
  fileName: string,
  fileContent: string,
  accountId: string
): Promise<{ imported: number; duplicates: number } | null> {
  const response = await page.request.post(`${API}/sync/import`, {
    multipart: {
      file: {
        name: fileName,
        mimeType: 'text/csv',
        buffer: Buffer.from(fileContent),
      },
      accountId,
    },
  });
  return response.ok() ? await response.json() : null;
}
