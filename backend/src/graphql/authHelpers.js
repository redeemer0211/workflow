import { GraphQLError } from 'graphql';

export function publicUser(u) {
  if (!u) return null;
  const { passwordHash, ...rest } = u;
  // onLeave is a non-null field in the schema; older records written
  // before this feature existed won't have it on disk, so default it
  // rather than let GraphQL fail trying to serialize `undefined`.
  if (rest.onLeave === undefined) rest.onLeave = false;
  return rest;
}

export function requireAuth(ctx) {
  if (!ctx.user) {
    throw new GraphQLError('Not authenticated', { extensions: { code: 'UNAUTHENTICATED' } });
  }
  return ctx.user;
}

export function requireRole(ctx, ...roles) {
  const user = requireAuth(ctx);
  if (!roles.includes(user.role)) {
    throw new GraphQLError('Forbidden', { extensions: { code: 'FORBIDDEN' } });
  }
  return user;
}

// For the handful of operations that also accept API-key auth (see
// context.js) — a real logged-in user with one of `roles` is allowed, OR
// a valid API key carrying `scope` is allowed. API keys never satisfy a
// role check on their own, and a role never satisfies a scope check on
// its own: the two are deliberately separate, narrower tiers.
export function authorizeRoleOrApiKey(ctx, roles, scope) {
  if (ctx.user && roles.includes(ctx.user.role)) return;
  if (ctx.apiKey && ctx.apiKey.scopes.includes(scope)) return;
  throw new GraphQLError('Forbidden', { extensions: { code: 'FORBIDDEN' } });
}
