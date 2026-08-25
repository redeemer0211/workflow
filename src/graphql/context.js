import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { store } from '../store.js';
import { hashApiKey } from '../utils/apiKeys.js';

// Runs once per GraphQL request. Every resolver reads req.user off this
// context instead of re-checking the cookie itself — much like Express
// middleware, but computed once and shared across every field resolver
// for that request.
export async function buildContext({ req, res }) {
  let user = null;
  const token = req.cookies && req.cookies.token;
  if (token) {
    try {
      // Pinning `algorithms` closes a real class of JWT bugs (algorithm
      // confusion attacks) — without it, `verify` will accept whatever
      // algorithm the token itself claims to use, not just the one this
      // server actually signs with.
      const payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'] });
      const users = await store.getUsers();
      user = users.find((u) => u.username === payload.username) || null;
    } catch (e) {
      user = null;
    }
  }

  // The separate, narrower machine-access tier: a request can present an
  // API key instead of (or alongside) a session cookie. It never becomes
  // `user` — see authorizeRoleOrApiKey in authHelpers.js for how the two
  // are checked independently, only for the specific operations that
  // opt into accepting either.
  let apiKey = null;
  const authHeader = req.headers && req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer wf_')) {
    const rawKey = authHeader.slice('Bearer '.length);
    const keyHash = hashApiKey(rawKey);
    const keys = await store.getApiKeys();
    const match = keys.find((k) => k.keyHash === keyHash && !k.revoked);
    if (match) {
      apiKey = match;
      // Best-effort, not awaited — recording last-used shouldn't add
      // latency to the request that's actually using the key.
      store.updateApiKeys((all) => {
        const rec = all.find((k) => k.id === match.id);
        if (rec) rec.lastUsedAt = new Date().toISOString();
      });
    }
  }

  // Per-request cache for store.getUsers(). Task.assignedToName and
  // Task.approvedByName are field resolvers, so a query returning N tasks
  // calls each of them N times — without this, that's N separate reads of
  // the whole users.json file for one request. Caching the *promise* (not
  // just its resolved value) means concurrent calls that land before the
  // first read finishes still share one read, not one each.
  let usersPromise = null;
  function getUsersCached() {
    if (!usersPromise) usersPromise = store.getUsers();
    return usersPromise;
  }

  return { req, res, user, apiKey, getUsersCached };
}
