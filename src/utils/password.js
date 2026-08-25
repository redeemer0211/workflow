import crypto from 'crypto';
import { promisify } from 'util';
import { config } from '../config.js';

const pbkdf2 = promisify(crypto.pbkdf2);

// --- Tunables -------------------------------------------------------------
// 210,000 is OWASP's current minimum recommendation for PBKDF2-HMAC-SHA256
// (2023 guidance). It's baked into the stored hash string below (not just
// read from this constant at verify time), so raising it later doesn't
// invalidate passwords hashed under the old count — comparePassword always
// re-derives using whatever iteration count is embedded in the hash.
const ITERATIONS = 210_000;
const KEY_LENGTH = 32; // 256-bit derived key
const DIGEST = 'sha256';
const SCHEME = 'pbkdf2_sha256';

// The pepper is a single secret shared by every password, stored only in
// backend/.env — never in the data files, never in the database. Unlike a
// salt (random per user, stored alongside the hash), the pepper's entire
// value as a *defense* is that an attacker who steals data/users.json still
// can't crack the hashes without also having the server's environment.
function derive(plain, salt, iterations) {
  return pbkdf2(String(plain) + config.passwordPepper, salt, iterations, KEY_LENGTH, DIGEST);
}

export async function hashPassword(plain) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = await derive(plain, salt, ITERATIONS);
  // Self-describing format — scheme$iterations$salt$hash — the same idea
  // bcrypt/argon2 hash strings use, so verification always knows exactly
  // how a given hash was produced even if ITERATIONS changes later.
  return `${SCHEME}$${ITERATIONS}$${salt}$${derived.toString('hex')}`;
}

export async function comparePassword(plain, stored) {
  if (typeof stored !== 'string') return false;
  const parts = stored.split('$');
  if (parts.length !== 4 || parts[0] !== SCHEME) return false;

  const [, iterStr, salt, hashHex] = parts;
  const iterations = parseInt(iterStr, 10);
  if (!Number.isInteger(iterations) || iterations <= 0) return false;

  const expected = Buffer.from(hashHex, 'hex');
  const actual = await derive(plain, salt, iterations);
  // Constant-time comparison — a plain === or Buffer.equals() leaks timing
  // information (it returns as soon as it finds a mismatched byte), which
  // in principle lets an attacker recover the hash byte-by-byte.
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

// crypto.randomInt is cryptographically secure, unlike Math.random() (which
// is a fast, predictable PRNG never meant for anything security-sensitive —
// it shouldn't be used to generate passwords, tokens, or salts).
export function genTempPassword(len = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let out = '';
  for (let i = 0; i < len; i++) out += chars[crypto.randomInt(chars.length)];
  return out;
}
