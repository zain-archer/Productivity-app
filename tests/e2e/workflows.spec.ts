import { test, expect } from '@playwright/test';
const suffix = Date.now().toString().slice(-7);
test('complete daily workflow with persistent tasks, goals, timer, contribution graph, appearance and wallpaper preview', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(
    page.getByRole('heading', { name: 'Small steps. Meaningful progress.' }),
  ).toBeVisible();
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button'),
  ).toHaveCount(4);
  // Create a real goal.
  await page.getByRole('button', { name: 'Goals', exact: true }).click();
  await page.getByRole('button', { name: 'Create goal', exact: true }).first().click();
  await page.getByLabel('Goal title', { exact: true }).fill(`Read more ${suffix}`);
  await page.getByLabel('Target progress', { exact: true }).fill('12');
  await page.getByLabel('Unit of measurement').fill('books');
  await page.getByRole('button', { name: 'Create goal', exact: true }).last().click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(
    page.getByRole('button', { name: `Read more ${suffix}`, exact: true }),
  ).toBeVisible();
  // Create a task linked to this goal.
  await page.getByRole('button', { name: 'Daily Tasks', exact: true }).click();
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await page.getByLabel('Task title', { exact: true }).fill(`Read chapter ${suffix}`);
  await page.getByLabel('Description', { exact: true }).fill('A deliberate step forward.');
  await page
    .getByLabel('Linked goal', { exact: true })
    .selectOption({ label: `Read more ${suffix}` });
  await page.getByLabel('Start time', { exact: true }).fill('09:00');
  await page.getByLabel('End time', { exact: true }).fill('09:30');
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Read chapter ${suffix}`, exact: true }),
  ).toBeVisible();
  await page.getByRole('button', { name: `Complete Read chapter ${suffix}`, exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Reopen Read chapter ${suffix}`, exact: true }),
  ).toBeVisible();
  // Exercise edit and timeline.
  await page.getByRole('button', { name: `Edit Read chapter ${suffix}`, exact: true }).click();
  await page.getByLabel('Task title', { exact: true }).fill(`Read chapter done ${suffix}`);
  await page.getByRole('button', { name: 'Save changes', exact: true }).click();
  await page.getByRole('button', { name: 'Timeline view', exact: true }).click();
  await expect(page.locator('.timeline-time').filter({ hasText: '09:00' })).toBeVisible();
  // Timestamp timer pauses/resumes and survives navigation and renderer restart.
  await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
  await page.getByLabel('Focus duration (minutes)', { exact: true }).fill('1');
  await page.getByRole('button', { name: 'Start session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause session', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Pause session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Resume session', exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Resume session', exact: true }).click();
  await page.getByRole('button', { name: 'Progress Dashboard', exact: true }).click();
  await expect(
    page.getByRole('group', { name: '365-day contribution graph' }).getByRole('button'),
  ).toHaveCount(365);
  await expect(page.locator('.heat-cell.heat-4').first()).toBeVisible();
  await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Pause session', exact: true })).toBeVisible();
  // Save theme and verify live wallpaper from actual database data.
  await page.getByRole('button', { name: 'Settings & preferences', exact: true }).click();
  await page.getByRole('button', { name: 'Dark & focused' }).click();
  await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByRole('button', { name: 'Wallpaper', exact: true }).click();
  await expect(
    page.getByAltText('Live wallpaper preview with your real productivity data'),
  ).toBeVisible();
  await page.getByRole('button', { name: 'Blue', exact: true }).click();
  await page.getByRole('button', { name: 'Save preferences', exact: true }).click();
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(
    page.getByRole('button', { name: `Read chapter done ${suffix}`, exact: true }),
  ).toBeVisible();
  // Let the real service clock complete a real one-minute session; no timer mocking.
  await page.getByRole('button', { name: 'Productivity Session', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start session', exact: true })).toBeVisible({
    timeout: 65000,
  });
  await expect(
    page.locator('.history-row').filter({ hasText: 'Focus session' }).first(),
  ).toBeVisible();
  await page.screenshot({ path: 'test-results/focus-session.png', fullPage: true });
  expect(errors).toEqual([]);
});
test('validates task times, supports date navigation, and confirms deletion', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Add task', exact: true }).click();
  await page.getByLabel('Task title', { exact: true }).fill(`Invalid schedule ${suffix}`);
  await page.getByLabel('Start time', { exact: true }).fill('15:00');
  await page.getByLabel('End time', { exact: true }).fill('14:00');
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  await expect(page.getByText('End time must be after start time', { exact: true })).toBeVisible();
  await page.getByLabel('End time', { exact: true }).fill('16:00');
  await page.getByRole('button', { name: 'Create task', exact: true }).click();
  await page
    .getByRole('button', { name: `Delete Invalid schedule ${suffix}`, exact: true })
    .click();
  await expect(page.getByRole('dialog', { name: 'Delete this task?' })).toBeVisible();
  await page.getByRole('button', { name: 'Delete task', exact: true }).click();
  await expect(
    page.getByRole('button', { name: `Invalid schedule ${suffix}`, exact: true }),
  ).toHaveCount(0);
  await page.getByRole('button', { name: 'Previous week', exact: true }).click();
  await page.getByRole('button', { name: 'Today', exact: true }).click();
});
