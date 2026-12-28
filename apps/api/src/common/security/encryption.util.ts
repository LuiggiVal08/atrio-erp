import * as crypto from 'crypto';

const KEY_BYTES = 32;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const PAYLOAD_PREFIX = 'enc_v1';
const MASK = '••••';

/** Thrown when encryption/decryption cannot be performed (missing key, bad payload, wrong key). */
export class EncryptionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EncryptionError';
  }
}

/**
 * Resolves the app master key from APP_ENCRYPTION_KEY.
 *
 * Accepted formats:
 * - 64 hex chars (32 bytes)
 * - base64 that decodes to exactly 32 bytes
 * - any other non-empty string is treated as a passphrase and derived to 32 bytes
 *   with SHA-256 (deterministic; suitable for local/dev, prefer base64/hex in prod).
 */
function loadKey(): Buffer {
  const raw = process.env.APP_ENCRYPTION_KEY?.trim();
  if (!raw) {
    throw new EncryptionError(
      'APP_ENCRYPTION_KEY is not configured; cannot encrypt/decrypt secrets at rest',
    );
  }
  if (/^[0-9a-fA-F]{64}$/.test(raw)) {
    return Buffer.from(raw, 'hex');
  }
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length === KEY_BYTES && decoded.toString('base64') === raw) {
    return decoded;
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

/**
 * Encrypts a plaintext secret with AES-256-GCM (random IV) using APP_ENCRYPTION_KEY.
 * Returns a self-describing payload: `enc.v1.<iv-b64>.<authTag-b64>.<ciphertext-b64>`.
 */
export function encryptSecret(plaintext: string): string {
  const key = loadKey();
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return [
    PAYLOAD_PREFIX,
    iv.toString('base64'),
    authTag.toString('base64'),
    ciphertext.toString('base64'),
  ].join('.');
}

/** Decrypts a payload produced by {@link encryptSecret}. Fails clearly on tampering/wrong key. */
export function decryptSecret(payload: string): string {
  const key = loadKey();
  const parts = payload.split('.');
  if (parts.length !== 4 || parts[0] !== PAYLOAD_PREFIX) {
    throw new EncryptionError('Invalid encrypted payload format');
  }
  const iv = Buffer.from(parts[1], 'base64');
  const authTag = Buffer.from(parts[2], 'base64');
  const ciphertext = Buffer.from(parts[3], 'base64');
  if (iv.length !== IV_BYTES || authTag.length !== AUTH_TAG_BYTES) {
    throw new EncryptionError('Invalid encrypted payload format');
  }
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(authTag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  } catch {
    throw new EncryptionError(
      'Failed to decrypt secret (wrong APP_ENCRYPTION_KEY or corrupted data)',
    );
  }
}

/** Whether a stored string looks like a payload produced by {@link encryptSecret}. */
export function isEncryptedSecret(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith(`${PAYLOAD_PREFIX}.`);
}

/**
 * Masks a secret for API responses: keeps only the last 4 characters
 * (and only when the value is long enough to not be revealed). Returns undefined when empty.
 */
export function maskSecret(value: string | undefined | null): string | undefined {
  if (!value) {
    return undefined;
  }
  return value.length >= 8 ? `${MASK}${value.slice(-4)}` : MASK;
}
