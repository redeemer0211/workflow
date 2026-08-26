import { store } from '../store.js';

// Now backed by the database instead of an in-process Map (see store.js's
// getLoginAttempts/updateLoginAttempts) — a plain in-memory Map only
// protects whichever single serverless instance handled a given request;
// this way the lockout is enforced consistently no matter which instance
// picks up the next attempt. The trade-off is every login attempt now
// costs a database round-trip, which is fine for an auth endpoint — it's
// not a hot path the way a list query is.
const MAX_ATTEMPTS = 5;
const WINDOW_MS = 15 * 60 * 1000; // 15 minutes

function keyFor(ip, username) {
  return (ip || 'unknown') + '::' + String(username || '').toLowerCase();
}

export async function isLoginLocked(ip, username) {
  const attempts = await store.getLoginAttempts();
  const rec = attempts[keyFor(ip, username)];
  if (!rec) return false;
  if (Date.now() - rec.firstAttemptAt > WINDOW_MS) return false;
  return rec.count >= MAX_ATTEMPTS;
}

export async function recordFailedLogin(ip, username) {
  await store.updateLoginAttempts((attempts) => {
    const key = keyFor(ip, username);
    const rec = attempts[key];
    if (!rec || Date.now() - rec.firstAttemptAt > WINDOW_MS) {
      attempts[key] = { count: 1, firstAttemptAt: Date.now() };
    } else {
      rec.count += 1;
    }
  });
}

export async function clearLoginAttempts(ip, username) {
  await store.updateLoginAttempts((attempts) => {
    delete attempts[keyFor(ip, username)];
  });
}

export async function remainingLockoutMinutes(ip, username) {
  const attempts = await store.getLoginAttempts();
  const rec = attempts[keyFor(ip, username)];
  if (!rec) return 0;
  return Math.max(1, Math.ceil((WINDOW_MS - (Date.now() - rec.firstAttemptAt)) / 60000));
}
