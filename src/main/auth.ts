import fs from 'node:fs';
import path from 'node:path';
import { promisify } from 'node:util';
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import type { SafeStorage } from 'electron';
const scrypt = promisify(scryptCallback);
type RecordData = { version: 1; displayName: string; salt: string; hash: string };
export class LocalAuth {
  private unlocked = false;
  constructor(
    private readonly file: string,
    private readonly safeStorage: SafeStorage,
  ) {}
  private async read(): Promise<RecordData | null> {
    if (!fs.existsSync(this.file)) return null;
    if (!this.safeStorage.isEncryptionAvailable())
      throw new Error('Secure OS credential storage is unavailable.');
    try {
      const bytes = fs.readFileSync(this.file);
      const value = JSON.parse(this.safeStorage.decryptString(bytes)) as RecordData;
      if (
        value.version !== 1 ||
        typeof value.displayName !== 'string' ||
        typeof value.salt !== 'string' ||
        typeof value.hash !== 'string'
      )
        throw new Error('Invalid account record');
      return value;
    } catch {
      throw new Error(
        'The local account record could not be read. Restore your app data or recreate the local account.',
      );
    }
  }
  async status() {
    const record = await this.read();
    return {
      configured: !!record,
      unlocked: this.unlocked,
      displayName: record?.displayName ?? '',
    };
  }
  isUnlocked() {
    return this.unlocked;
  }
  async setup(displayName: string, password: string) {
    if (await this.read()) throw new Error('A local account already exists on this device.');
    if (!this.safeStorage.isEncryptionAvailable())
      throw new Error('Secure OS credential storage is unavailable on this device.');
    const salt = randomBytes(16);
    const hash = (await scrypt(password, salt, 64)) as Buffer;
    const record: RecordData = {
      version: 1,
      displayName: displayName.trim(),
      salt: salt.toString('hex'),
      hash: hash.toString('hex'),
    };
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temp = `${this.file}.tmp`;
    fs.writeFileSync(temp, this.safeStorage.encryptString(JSON.stringify(record)), { mode: 0o600 });
    fs.renameSync(temp, this.file);
    this.unlocked = true;
    return { displayName: record.displayName };
  }
  async unlock(password: string) {
    const record = await this.read();
    if (!record) throw new Error('Set up your local account first.');
    const actual = (await scrypt(password, Buffer.from(record.salt, 'hex'), 64)) as Buffer;
    const expected = Buffer.from(record.hash, 'hex');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new Error('That password does not match this local account.');
    this.unlocked = true;
    return { displayName: record.displayName };
  }
  lock() {
    this.unlocked = false;
  }
}
