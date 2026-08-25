import crypto from 'crypto';

// Note the contrast with utils/password.js: this uses plain SHA-256, no
// salt, no pepper, no iterations — and that's correct here. Passwords are
// low-entropy secrets a human chose, guessable, so hashing them needs to be
// deliberately slow (PBKDF2/bcrypt/argon2) to resist brute-forcing. An
// invite token is 256 bits of crypto.randomBytes — already far too much
// entropy to brute-force — so a single fast SHA-256 is exactly the right
// tool for "let me look this up without storing the raw secret."

export function generateInviteToken() {
  return crypto.randomBytes(32).toString('hex');
}

export function hashInviteToken(rawToken) {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}
