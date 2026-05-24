import { test, expect } from '@playwright/test';

// These tests require a running dev server and configured Supabase.
// Run with: npx playwright test

test.describe('smoke tests', () => {
  test('home page loads', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveTitle(/Fairway/);
  });

  test('unauthenticated user is redirected from trip page', async ({ page }) => {
    await page.goto('/trips/1');
    // Should redirect to home/login
    await expect(page).not.toHaveURL('/trips/1');
  });

  test('TV draft page loads without nav', async ({ page }) => {
    // TV route should not have bottom tab bar
    await page.goto('/trips/1/tv/draft');
    const nav = page.locator('[aria-label="Primary"]');
    await expect(nav).not.toBeVisible();
  });
});
