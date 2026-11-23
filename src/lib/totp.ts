import crypto from 'node:crypto';

/**
 * Time-based one-time passwords (RFC 6238).
 *
 * Implemented directly rather than pulling in a dependency: the algorithm is
 * small, and keeping it here makes the storage format (an encrypted secret
 * plus SHA-256 hashed recovery codes) explicit.
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const DIGITS = 6;
const PERIOD_SECONDS = 30;
/** How many periods either side of "now" are still accepted. */
const WINDOW = 1;

interface TotpOptions {
  issuer: string;
  account: string;
}

/** Generate a new random base32 secret. */
export function generateSecret(bytes = 20): string {
  const buffer = crypto.randomBytes(bytes);
  let bits = 0;
  let value = 0;
  let output = '';

  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }

  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }

  return output;
}

/** Decode a base32 string into its raw bytes. */
function base32Decode(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');

  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const char of clean) {
    const index = BASE32_ALPHABET.indexOf(char);
    if (index === -1) {
      throw new Error('Invalid base32 character');
    }
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }

  return Buffer.from(bytes);
}

/** The code an authenticator app shows for a given moment. */
function generateCode(secret: string, timestamp = Date.now()): string {
  const counter = Math.floor(timestamp / 1000 / PERIOD_SECONDS);
  const counterBuffer = Buffer.alloc(8);
  counterBuffer.writeBigUInt64BE(BigInt(counter));

  const digest = crypto
    .createHmac('sha1', base32Decode(secret))
    .update(counterBuffer)
    .digest();

  const offset = digest[digest.length - 1] & 0x0f;
  const binary =
    ((digest[offset] & 0x7f) << 24) |
    ((digest[offset + 1] & 0xff) << 16) |
    ((digest[offset + 2] & 0xff) << 8) |
    (digest[offset + 3] & 0xff);

  return String(binary % 10 ** DIGITS).padStart(DIGITS, '0');
}

/**
 * Check a user-supplied code, allowing for a little clock drift.
 */
export function verifyCode(
  secret: string,
  code: string,
  timestamp = Date.now()
): boolean {
  const candidate = code.trim().replace(/\s/g, '');
  if (!/^\d{6}$/.test(candidate)) return false;

  for (let drift = -WINDOW; drift <= WINDOW; drift++) {
    const expected = generateCode(
      secret,
      timestamp + drift * PERIOD_SECONDS * 1000
    );
    if (
      expected.length === candidate.length &&
      crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(candidate))
    ) {
      return true;
    }
  }

  return false;
}

/** The `otpauth://` URI that authenticator apps consume. */
export function buildOtpAuthUri(secret: string, options: TotpOptions): string {
  const label = encodeURIComponent(
    `${options.issuer}:${options.account}`
  );
  const params = new URLSearchParams({
    secret,
    issuer: options.issuer,
    algorithm: 'SHA1',
    digits: String(DIGITS),
    period: String(PERIOD_SECONDS),
  });

  return `otpauth://totp/${label}?${params.toString()}`;
}

/** A fresh set of single-use recovery codes. */
export function generateRecoveryCodes(count = 10): string[] {
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const raw = crypto.randomBytes(5).toString('hex').toUpperCase();
    codes.push(`${raw.slice(0, 5)}-${raw.slice(5, 10)}`);
  }
  return codes;
}

/** Hash a recovery code for storage. */
export function hashRecoveryCode(code: string): string {
  return crypto
    .createHash('sha256')
    .update(code.trim().toUpperCase())
    .digest('hex');
}
