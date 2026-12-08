import { afterEach, describe, expect, it } from 'vitest';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { LocalAuth } from '../src/main/auth';
import type { SafeStorage } from 'electron';
const dirs: string[] = [];
async function folder() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'focus-auth-'));
  dirs.push(dir);
  return dir;
}
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});
function safeStorageFixture() {
  return {
    isEncryptionAvailable: () => true,
    encryptString: (value: string) => Buffer.from(value.split('').reverse().join('')),
    decryptString: (value: Buffer) => value.toString().split('').reverse().join(''),
  } as unknown as SafeStorage;
}
describe('device-local account lock', () => {
  it('creates an encrypted local account, locks it, and verifies password on unlock', async () => {
    const file = path.join(await folder(), 'account.bin');
    const auth = new LocalAuth(file, safeStorageFixture());
    expect(await auth.status()).toMatchObject({ configured: false, unlocked: false });
    await auth.setup('Sam', 'private password');
    expect(auth.isUnlocked()).toBe(true);
    auth.lock();
    expect(auth.isUnlocked()).toBe(false);
    await expect(auth.unlock('wrong password')).rejects.toThrow('does not match');
    expect(auth.isUnlocked()).toBe(false);
    await expect(auth.unlock('private password')).resolves.toEqual({ displayName: 'Sam' });
  });
  it('requires secure storage and prevents creating a second local account', async () => {
    const file = path.join(await folder(), 'account.bin');
    const denied = { isEncryptionAvailable: () => false } as unknown as SafeStorage;
    await expect(new LocalAuth(file, denied).setup('Sam', 'private password')).rejects.toThrow(
      'Secure OS credential storage',
    );
    const auth = new LocalAuth(file, safeStorageFixture());
    await auth.setup('Sam', 'private password');
    await expect(auth.setup('Another', 'different password')).rejects.toThrow('already exists');
  });
});
