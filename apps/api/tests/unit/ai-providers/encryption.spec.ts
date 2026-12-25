import {
  decryptSecret,
  encryptSecret,
  isEncryptedSecret,
  maskSecret,
} from '../../../src/common/security/encryption.util';

const HEX_KEY = 'a'.repeat(64);
const B64_KEY = Buffer.from('k'.repeat(32), 'utf8').toString('base64');

describe('encryption util (AES-256-GCM)', () => {
  const originalKey = process.env.APP_ENCRYPTION_KEY;

  beforeEach(() => {
    delete process.env.APP_ENCRYPTION_KEY;
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.APP_ENCRYPTION_KEY;
    } else {
      process.env.APP_ENCRYPTION_KEY = originalKey;
    }
  });

  it('roundtrips a secret with a hex-encoded 32-byte key', () => {
    process.env.APP_ENCRYPTION_KEY = HEX_KEY;
    const payload = encryptSecret('sk-tenant-secret-123');

    expect(isEncryptedSecret(payload)).toBe(true);
    expect(payload).not.toContain('sk-tenant-secret-123');
    expect(decryptSecret(payload)).toBe('sk-tenant-secret-123');
  });

  it('roundtrips a secret with a base64-encoded 32-byte key', () => {
    process.env.APP_ENCRYPTION_KEY = B64_KEY;
    const payload = encryptSecret('{"client_email":"svc@gcp.iam"}');

    expect(decryptSecret(payload)).toBe('{"client_email":"svc@gcp.iam"}');
  });

  it('derives a key from a plain passphrase deterministically', () => {
    process.env.APP_ENCRYPTION_KEY = 'dev-passphrase-not-recommended';
    const payload = encryptSecret('roundtrip');

    expect(decryptSecret(payload)).toBe('roundtrip');
  });

  it('produces a random IV so identical plaintexts encrypt differently', () => {
    process.env.APP_ENCRYPTION_KEY = HEX_KEY;

    const first = encryptSecret('same-input');
    const second = encryptSecret('same-input');

    expect(first).not.toBe(second);
    expect(decryptSecret(first)).toBe('same-input');
    expect(decryptSecret(second)).toBe('same-input');
  });

  it('throws a clear error when APP_ENCRYPTION_KEY is missing', () => {
    expect(() => encryptSecret('secret')).toThrow(
      /APP_ENCRYPTION_KEY is not configured/,
    );
  });

  it('fails clearly when decrypting with a different key', () => {
    process.env.APP_ENCRYPTION_KEY = HEX_KEY;
    const payload = encryptSecret('secret');

    process.env.APP_ENCRYPTION_KEY = 'b'.repeat(64);
    expect(() => decryptSecret(payload)).toThrow(/decrypt/i);
  });

  it('fails clearly on a malformed payload', () => {
    process.env.APP_ENCRYPTION_KEY = HEX_KEY;

    expect(() => decryptSecret('not-an-encrypted-payload')).toThrow(/encrypted payload/i);
    expect(() => decryptSecret('enc.v1.only.two')).toThrow(/encrypted payload/i);
  });

  describe('maskSecret', () => {
    it('keeps only the last 4 characters for long secrets', () => {
      expect(maskSecret('sk-1234567890abcdef')).toBe('••••cdef');
    });

    it('does not reveal short secrets', () => {
      expect(maskSecret('abc')).toBe('••••');
      expect(maskSecret('')).toBeUndefined();
      expect(maskSecret(undefined)).toBeUndefined();
    });
  });
});
