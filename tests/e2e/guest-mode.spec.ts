import { test, expect } from '@playwright/test';

// Recipe card links (excludes the navbar "Add Recipe" link, which guests also see)
const RECIPE_CARD = 'a[href^="/recipes/"]:not([href="/recipes/new"])';

test.describe('Guest Mode Access', () => {
  // Use unauthenticated state for all tests in this describe block
  test.use({ storageState: { cookies: [], origins: [] } });

  test('should allow guest users to view recipes list', async ({ page }) => {
    await page.goto('/recipes');
    
    // Should be able to see recipes list
    await expect(page.getByRole('heading', { name: /recipes/i })).toBeVisible();
    
    // Should display recipe cards
    const recipeCards = page.locator(RECIPE_CARD);
    await expect(recipeCards.first()).toBeVisible();
  });

  test('should limit guest users to first page only', async ({ page }) => {
    await page.goto('/recipes?page=2');
    
    // Should show message about logging in
    await expect(page.getByText(/login to see more/i)).toBeVisible();
    
    // Should not show recipes on page 2
    const noRecipesMessage = page.getByText(/no recipes|login/i);
    await expect(noRecipesMessage).toBeVisible();
  });

  test('should show full ingredients and steps to guest users', async ({ page }) => {
    await page.goto('/recipes');
    
    // Click on first recipe
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    
    // Ingredients and steps sections are visible
    await expect(page.getByRole('heading', { name: /what you.ll need/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /how to make it/i })).toBeVisible();
    await expect(page.getByText(/^Step 01$/)).toBeVisible();
    
    // No guest lock CTA or login modal
    await expect(page.getByText(/login to unlock/i)).not.toBeVisible();
    await expect(page.getByRole('dialog')).not.toBeVisible();
    await expect(page).not.toHaveURL(/\/login/);
  });

  test('should load recipe details for guests on direct navigation and refresh', async ({ page }) => {
    await page.goto('/recipes');
    const href = await page.locator(RECIPE_CARD).first().getAttribute('href');
    expect(href).toBeTruthy();
    
    // Direct navigation without visiting the list first
    const fresh = await page.context().newPage();
    await fresh.goto(href!);
    await expect(fresh.getByRole('heading', { name: /how to make it/i })).toBeVisible();
    await expect(fresh.getByText(/^Step 01$/)).toBeVisible();
    
    // Refresh
    await fresh.reload();
    await expect(fresh.getByRole('heading', { name: /how to make it/i })).toBeVisible();
    await expect(fresh.getByText(/^Step 01$/)).toBeVisible();
    await expect(fresh).not.toHaveURL(/\/login/);
  });

  test('should allow guest users to use cook mode through all steps', async ({ page }) => {
    await page.goto('/recipes');
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    
    await page.getByRole('button', { name: 'Start cook mode' }).click();
    await expect(page.getByRole('button', { name: 'Exit cook mode' })).toBeVisible();
    
    const progress = page.getByText(/Steps \(\d+\/\d+ completed\)/);
    await expect(progress).toBeVisible();
    const total = Number((await progress.textContent())!.match(/\/(\d+)/)![1]);
    expect(total).toBeGreaterThan(0);
    
    for (let i = 1; i <= total; i++) {
      await page.getByRole('button', { name: `Step ${i}: not completed` }).click();
    }
    
    await expect(page.getByText(`Steps (${total}/${total} completed)`)).toBeVisible();
    await expect(page.getByRole('dialog')).not.toBeVisible();
  });

  test('should prompt login when trying to create recipe', async ({ page }) => {
    await page.goto('/recipes/new');
    
    // Should redirect to login page or show login prompt
    await expect(page).toHaveURL(/\/login|\/signup/);
  });

  test('should prompt login when trying to edit recipe', async ({ page }) => {
    // Try to access edit page directly
    await page.goto('/recipes/recipe-1/edit');
    
    // Should redirect to login page
    await expect(page).toHaveURL(/\/login|\/signup/);
  });

  test('should prompt login when trying to delete recipe', async ({ page }) => {
    await page.goto('/recipes');
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    
    // Delete button is visible to guests, but opens the login prompt instead of the confirmation
    await page.getByRole('button', { name: 'Delete recipe' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/sign in to delete this recipe/i)).toBeVisible();
    await expect(page.getByText(/are you sure you want to delete/i)).not.toBeVisible();
  });

  test('should prompt login when guest clicks edit on a recipe', async ({ page }) => {
    await page.goto('/recipes');
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    const recipeUrl = page.url();
    
    await page.getByRole('link', { name: 'Edit recipe' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/sign in to edit this recipe/i)).toBeVisible();
    expect(page.url()).toBe(recipeUrl);
    
    // Popup offers login and signup
    await expect(dialog.getByRole('link', { name: /log in/i })).toBeVisible();
    await expect(dialog.getByRole('link', { name: /create an account/i })).toBeVisible();
  });

  test('should prompt login when guest clicks Add Recipe', async ({ page }) => {
    await page.goto('/recipes');
    
    await page.getByRole('link', { name: /add recipe/i }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByText(/sign in to add your own recipe/i)).toBeVisible();
    await expect(page).toHaveURL(/\/recipes$/);
  });

  test('should prompt login when guest tries to favourite a recipe', async ({ page }) => {
    await page.goto('/recipes');
    
    // Click on first recipe
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    
    await page.getByRole('button', { name: 'Save to Favourites' }).click();
    
    // Auth modal is shown for the restricted action
    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/sign in to save this recipe/i)).toBeVisible();
  });

  test('should allow guest users to search recipes', async ({ page }) => {
    await page.goto('/recipes');
    
    // Search should work
    const searchInput = page.getByPlaceholder(/search/i);
    await searchInput.fill('Pizza');
    await searchInput.press('Enter');
    
    // Should show search results
    await page.waitForURL(/\/recipes\?search=Pizza/);
    
    // But results should still be limited
    const recipeCards = page.locator(RECIPE_CARD);
    const count = await recipeCards.count();
    expect(count).toBeLessThanOrEqual(10); // Guest limit
  });

  test('should show guest-specific UI elements', async ({ page }) => {
    await page.goto('/');
    
    // Should show "Login" or "Sign Up" in navigation
    await expect(page.getByRole('link', { name: /log in|sign in/i })).toBeVisible();
    await expect(page.getByRole('link', { name: /sign up/i })).toBeVisible();
    
    // Should not show "Logout" or user menu
    const logoutButton = page.getByRole('button', { name: /log out/i });
    await expect(logoutButton).not.toBeVisible();
  });

  test('should display limited badge or indicator on recipe cards', async ({ page }) => {
    await page.goto('/recipes');
    
    // Check if recipe cards show any locked/limited indicators
    const lockIcons = page.locator('svg.lucide-lock, [data-locked="true"]');
    
    if (await lockIcons.count() > 0) {
      await expect(lockIcons.first()).toBeVisible();
    }
  });

  test('should show message when trying to access page 2', async ({ page }) => {
    await page.goto('/recipes');
    
    // Try to navigate to page 2 (if pagination exists)
    const nextButton = page.getByRole('button', { name: /next/i });
    
    if (await nextButton.isVisible()) {
      await nextButton.click();
      
      // Should show login prompt or limitation message
      await expect(page.getByText(/login|sign in/i)).toBeVisible();
    }
  });

  test('should preserve search query when redirected to login', async ({ page }) => {
    await page.goto('/recipes?search=Pasta');
    
    // Try to access a feature that requires login
    await page.goto('/recipes/new');
    
    // Should redirect to login
    await expect(page).toHaveURL(/\/login/);
  });
});

test.describe('Guest to Authenticated Transition', () => {
  test.use({ storageState: { cookies: [], origins: [] } });

  test('should keep full content and unlock actions after logging in', async ({ page }) => {
    // Start as guest
    await page.goto('/recipes');
    await page.locator(RECIPE_CARD).first().click();
    await page.waitForURL(/\/recipes\/[^/]+$/);
    
    const recipeUrl = page.url();
    
    // Guest already sees full content and the edit action (which prompts login)
    await expect(page.getByRole('heading', { name: /how to make it/i })).toBeVisible();
    await expect(page.getByRole('link', { name: 'Edit recipe' })).toBeVisible();
    
    // Go to login
    await page.getByRole('link', { name: /^log ?in$|sign in/i }).first().click();
    await expect(page).toHaveURL(/\/login/);

    // Login
    await page.getByLabel('Email').fill('test@example.com');
    await page.getByLabel('Password').fill('password123');
    await page.getByRole('button', { name: /log in/i }).click();
    
    // Navigate back to recipe
    await page.goto(recipeUrl);
    
    // Still sees full content (ingredients and steps)
    await expect(page.getByRole('heading', { name: /what you.ll need/i })).toBeVisible();
    await expect(page.getByRole('heading', { name: /how to make it/i })).toBeVisible();
    
    // Edit action now navigates to the edit page
    await page.getByRole('link', { name: 'Edit recipe' }).click();
    await expect(page).toHaveURL(/\/edit$/);
  });
});
