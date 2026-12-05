import { test, expect } from '@playwright/test';
const suffix = Date.now().toString().slice(-7);
test('notes autosave, search, pin, persist across navigation/reload, and require confirmation to delete', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await expect(
    page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button'),
  ).toHaveCount(5);
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Good ideas deserve a place.' })).toBeVisible();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note title', { exact: true }).fill(`Reading journal ${suffix}`);
  await page
    .getByLabel('Note content', { exact: true })
    .fill('One deliberate page at a time.\nA quiet thought worth keeping.');
  await expect(page.locator('.note-save-status')).toHaveText('All changes saved');
  await page
    .getByLabel('Note content', { exact: true })
    .fill('A flush must not load the old card text.');
  await page
    .locator('.note-card')
    .filter({ hasText: `Reading journal ${suffix}` })
    .click();
  await expect(page.getByLabel('Note content', { exact: true })).toHaveValue(
    'A flush must not load the old card text.',
  );
  await page.getByRole('button', { name: 'Pin note', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Unpin note', exact: true })).toBeVisible();
  await page
    .getByLabel('Note content', { exact: true })
    .fill('Changed just before switching tabs.');
  await page.getByRole('button', { name: 'Daily Tasks', exact: true }).click();
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await expect(page.locator('.note-save-status')).toHaveText('All changes saved');
  await page.reload();
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await page
    .locator('.note-card')
    .filter({ hasText: `Reading journal ${suffix}` })
    .click();
  await expect(page.getByLabel('Note content', { exact: true })).toHaveValue(
    'Changed just before switching tabs.',
  );
  await expect(page.getByRole('button', { name: 'Unpin note', exact: true })).toBeVisible();
  await page.getByLabel('Search notes', { exact: true }).fill('no matching thought at all');
  await expect(page.getByText('No notes match your search.')).toBeVisible();
  await page.getByLabel('Search notes', { exact: true }).fill('');
  await page.getByRole('button', { name: 'Delete note', exact: true }).click();
  await page.getByRole('button', { name: 'Keep note', exact: true }).click();
  await expect(page.getByLabel('Note title', { exact: true })).toHaveValue(
    `Reading journal ${suffix}`,
  );
  await page.getByRole('button', { name: 'Delete note', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Delete this note?' })
    .getByRole('button', { name: 'Delete note', exact: true })
    .click();
  await expect(
    page.locator('.note-card').filter({ hasText: `Reading journal ${suffix}` }),
  ).toHaveCount(0);
  expect(errors).toEqual([]);
});
test('local assistant protocol: note attachment, streamed reply, model download, cancel, saved history and answer-to-note', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto('/');
  await page.getByRole('button', { name: 'Notes', exact: true }).click();
  await page.getByRole('button', { name: 'New note', exact: true }).click();
  await page.getByLabel('Note title', { exact: true }).fill(`A plan to reflect on ${suffix}`);
  await page
    .getByLabel('Note content', { exact: true })
    .fill('Read for twenty minutes after breakfast.');
  await expect(page.locator('.note-save-status')).toHaveText('All changes saved');
  await page.locator('.note-ask').click();
  const chat = page.getByRole('complementary', { name: 'Focus local AI assistant' });
  await expect(chat).toBeVisible();
  await expect(page.getByLabel('Attach note to message')).not.toHaveValue('');
  await expect(page.getByRole('button', { name: 'Send message', exact: true })).toHaveCount(0);
  await expect(page.locator('.assistant-setup-toggle')).toContainText('Local · CPU mode');
  await page.getByLabel('Message Focus', { exact: true }).fill('Help me think through this plan');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.locator('.chat-message.assistant .chat-message-text').first()).toHaveText(
    'Protocol fixture reply. Take one small step, then reflect.',
  );
  await expect(
    page.getByRole('button', { name: 'Open voice conversation', exact: true }),
  ).toBeVisible();
  await expect(page.locator('.chat-attachment').first()).toContainText(
    `A plan to reflect on ${suffix}`,
  );
  await page.getByRole('button', { name: 'Save as note', exact: true }).first().click();
  await expect(page.getByRole('status').filter({ hasText: 'Reply saved to Notes' })).toBeVisible();
  await page.getByRole('button', { name: 'Close assistant', exact: true }).click();
  await expect(
    page.locator('.note-card').filter({ hasText: 'Protocol fixture reply.' }),
  ).toHaveCount(1);
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await page.locator('.assistant-setup-toggle').click();
  await page.getByLabel('Local model', { exact: true }).selectOption('llama3.2:1b');
  await page.getByRole('button', { name: /Download model/ }).click();
  await expect(
    page.getByText('Model installed and ready on this computer', { exact: true }),
  ).toBeVisible();
  await page.locator('.assistant-setup-toggle').click();
  await page.getByLabel('Message Focus', { exact: true }).fill('slow protocol fixture');
  await page.getByRole('button', { name: 'Send message', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Stop reply', exact: true })).toBeVisible();
  await expect(page.locator('.chat-message.assistant').last()).toContainText(
    'A slow fixture chunk.',
  );
  await page.getByRole('button', { name: 'Stop reply', exact: true }).click();
  await expect(page.getByText('Stopped · partial reply kept', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Open local assistant', exact: true }).click();
  await expect(page.locator('.chat-message.assistant').first()).toContainText(
    'Protocol fixture reply.',
  );
  await expect(page.getByText('Stopped · partial reply kept', { exact: true })).toBeVisible();
  await expect(page.locator('.assistant-setup-toggle')).toContainText('Llama 3.2');
  await page.getByRole('button', { name: 'Delete conversation', exact: true }).click();
  await page
    .getByRole('dialog', { name: 'Delete this conversation?' })
    .getByRole('button', { name: 'Delete conversation', exact: true })
    .click();
  await expect(page.locator('.chat-message')).toHaveCount(0);
  expect(errors).toEqual([]);
});
