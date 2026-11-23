import crypto from 'node:crypto';

/**
 * Symmetric encryption for secrets at rest.
 *
 * The TOTP seed is a long-lived credential: if the database leaks, an
 * attacker could generate valid codes. It is therefore encrypted with a key
 * derived from `AUTH_SECRET` using AES-256-GCM.
 */

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function getKey(): Buffer {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    throw new Error('AUTH_SECRET is not set; cannot encrypt secrets');
  }
  return crypto.createHash('sha256').update(secret).digest();
}

/** Encrypt a string, returning `iv:tag:ciphertext` (all base64). */
export function encrypt(plaintext: string): string {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, 'utf8'),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();

  return [iv, tag, encrypted].map((b) => b.toString('base64')).join(':');
}

/**
 * Decrypt a value produced by {@link encrypt}.
 *
 * Returns null when the value is malformed or was encrypted with a different
 * key, so a rotated `AUTH_SECRET` degrades to "2FA not configured" instead of
 * locking the user out.
 */
export function decrypt(value: string): string | null {
  try {
    const [ivPart, tagPart, dataPart] = value.split(':');
    if (!ivPart || !tagPart || !dataPart) return null;

    const decipher = crypto.createDecipheriv(
      ALGORITHM,
      getKey(),
      Buffer.from(ivPart, 'base64')
    );
    decipher.setAuthTag(Buffer.from(tagPart, 'base64'));

    return Buffer.concat([
      decipher.update(Buffer.from(dataPart, 'base64')),
      decipher.final(),
    ]).toString('utf8');
  } catch {
    return null;
  }
}
