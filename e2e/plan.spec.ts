import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];

for (const colorScheme of ['light', 'dark'] as const) {
  test(`plans an event end to end with full axe WCAG 2.2 AA & CSP audit (${colorScheme})`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.emulateMedia({ colorScheme });
    const date = new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10);
    const response = await page.goto('/');
    const csp = response?.headers()['content-security-policy'] ?? '';
    expect(csp).toContain("'nonce-");
    expect(csp).not.toContain("'unsafe-inline'");

    const initialAxe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(initialAxe.violations).toEqual([]);

    await page.getByLabel('Event type').fill('Tech Hackathon');
    await page.getByLabel('Event date').fill(date);
    await page.getByLabel('Budget (INR)').fill('123457');
    await page.getByRole('button', { name: 'Plan my event' }).click();

    await expect(page.getByRole('heading', { name: 'Your plan' })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('table', { name: 'Schedule' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Budget split' })).toBeVisible();
    await expect(page.getByRole('table', { name: 'Checklist' })).toBeVisible();
    await expect(page.getByText('Devil’s Advocate').first()).toBeVisible();
    await expect(page.getByText('Event: Tech Hackathon')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Print plan' })).toBeVisible();

    const firstTask = page.getByRole('checkbox').first();
    await firstTask.check();
    await expect(firstTask).toBeChecked();

    const completedAxe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
    expect(completedAxe.violations).toEqual([]);
    expect(errors).toEqual([]);
  });
}

test('supports keyboard skip navigation, accessible validation errors, and strict CSP on 404', async ({
  page,
}) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  const skip = page.getByRole('link', { name: 'Skip to main content' });
  await expect(skip).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();

  await page.getByRole('button', { name: 'Plan my event' }).click();
  await expect(page.getByRole('alert').filter({ hasText: /Please fix/ })).toBeVisible();
  const invalidAxe = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  expect(invalidAxe.violations).toEqual([]);

  const missing = await page.goto('/nonexistent-route-check');
  expect(missing?.status()).toBe(404);
  expect(missing?.headers()['content-security-policy'] ?? '').not.toContain("'unsafe-inline'");
});
