import { store } from '../store.js';

// Keeps the log from growing unbounded on a long-running server — 5000
// entries is generous for a small internal tool; oldest entries are
// trimmed first once the log exceeds that.
const MAX_ENTRIES = 5000;

function requestIp(ctx) {
  return (ctx && ctx.req && (ctx.req.ip || (ctx.req.socket && ctx.req.socket.remoteAddress))) || null;
}

async function append(entry) {
  const full = {
    id: 'log_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
    timestamp: new Date().toISOString(),
    ...entry,
  };
  // Goes through the same atomic mutate() as everything else in store.js —
  // concurrent actions logging at the same moment won't clobber each
  // other's entries any more than they'll clobber each other's data.
  await store.updateAuditLog((log) => {
    log.push(full);
    if (log.length > MAX_ENTRIES) log.splice(0, log.length - MAX_ENTRIES);
  });
  return full;
}

// The common case: something the currently-authenticated user did.
export function logAction(ctx, action, { targetType = null, targetId = null, summary = null, metadata = null } = {}) {
  return append({
    actorUsername: ctx.user ? ctx.user.username : null,
    actorRole: ctx.user ? ctx.user.role : null,
    ip: requestIp(ctx),
    action,
    targetType,
    targetId,
    summary: summary || action,
    metadata: metadata ? JSON.stringify(metadata) : null,
  });
}

// For actions with no session yet (a login attempt, successful or not) —
// the actor has to be passed explicitly rather than read off ctx.user.
export function logRaw(ctx, { actorUsername = null, actorRole = null, action, targetType = null, targetId = null, summary = null, metadata = null }) {
  return append({
    actorUsername,
    actorRole,
    ip: requestIp(ctx),
    action,
    targetType,
    targetId,
    summary: summary || action,
    metadata: metadata ? JSON.stringify(metadata) : null,
  });
}
