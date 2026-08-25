// In-memory only — resets on server restart. That's a deliberate
// trade-off: this exists to slow down sustained automated password
// guessing against a specific username, not to be a permanent blocklist
// (which would need to survive restarts and would belong in the store).
// A restart clearing it is a minor, rare cost for not needing a database
// table just for this.
const attempts = new Map(); // "ip::username" -> { count, firstAttemptAt }

const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function keyFor(ip, username) {
  return (ip || 'unknown') + '::' + String(username || '').toLowerCase();
}

export function isLoginLocked(ip, username) {
  const rec = attempts.get(keyFor(ip, username));
  if (!rec) return false;
  if (Date.now() - rec.firstAttemptAt > WINDOW_MS) {
    attempts.delete(keyFor(ip, username));
    return false;
  }
  return rec.count >= MAX_ATTEMPTS;
}

export function recordFailedLogin(ip, username) {
  const key = keyFor(ip, username);
  const rec = attempts.get(key);
  if (!rec || Date.now() - rec.firstAttemptAt > WINDOW_MS) {
    attempts.set(key, { count: 1, firstAttemptAt: Date.now() });
  } else {
    rec.count += 1;
  }
}

export function clearLoginAttempts(ip, username) {
  attempts.delete(keyFor(ip, username));
}

export function remainingLockoutMinutes(ip, username) {
  const rec = attempts.get(keyFor(ip, username));
  if (!rec) return 0;
  return Math.max(1, Math.ceil((WINDOW_MS - (Date.now() - rec.firstAttemptAt)) / 60000));
}
