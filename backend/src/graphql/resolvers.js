import { GraphQLError } from 'graphql';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { store } from '../store.js';
import { config } from '../config.js';
import { hashPassword, comparePassword, genTempPassword } from '../utils/password.js';
import { generateInviteToken, hashInviteToken } from '../utils/tokens.js';
import { sendInviteEmail, usingConsoleFallback } from '../utils/email.js';
import { sanitizeText, sanitizeUsername } from '../utils/sanitize.js';
import { generateApiKey, hashApiKey } from '../utils/apiKeys.js';
import { isLoginLocked, recordFailedLogin, clearLoginAttempts, remainingLockoutMinutes } from '../utils/loginRateLimit.js';
import { publicUser, requireAuth, requireRole, authorizeRoleOrApiKey } from './authHelpers.js';
import { logAction, logRaw } from './auditLog.js';

const googleClient = config.googleClientId ? new OAuth2Client(config.googleClientId) : null;

const LOCKED_STATUSES = ['in_progress', 'pending_approval', 'approved'];
const INVITE_EXPIRY_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// The three actions an employee themselves triggers on a task. These now
// live exclusively on the TL dashboard's activity log — deliberately not
// shown to admin, and nothing else (logins, profile/password changes,
// invite acceptance) is shown to TLs. See the auditLog resolver below.
const EMPLOYEE_TASK_ACTIONS = ['task.started', 'task.paused', 'task.resumed', 'task.stage1_submitted', 'task.completed'];

async function nameFor(ctx, username) {
  if (!username) return '';
  const users = await ctx.getUsersCached();
  const u = users.find((x) => x.username === username);
  return u && u.fullName ? u.fullName : username;
}

function setAuthCookie(res, username) {
  const token = jwt.sign({ username }, config.jwtSecret, { expiresIn: '8h', algorithm: 'HS256' });
res.cookie("token", token, {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  path: "/",
  maxAge: 8 * 60 * 60 * 1000
});
}

// A handful of resolvers now accept either a real user session or an API
// key (see authorizeRoleOrApiKey) — this gives audit summaries a sensible
// actor name either way, instead of crashing on `ctx.user.username` when
// there's no user.
function actorLabel(ctx) {
  if (ctx.user) return ctx.user.username;
  if (ctx.apiKey) return `API key "${ctx.apiKey.name}"`;
  return 'unknown';
}

// Shared by changeUsername (admin renaming someone else) and
// changeMyUsername (self-service) — the users.json update itself differs
// between the two (different permission rules), but a username is a
// foreign key of sorts everywhere else it's referenced, and cascading that
// rename is identical in both cases. Historical audit log entries are
// deliberately left alone: an audit trail should record the identity in
// use *at the time*, not get silently rewritten after the fact.
async function cascadeUsernameRename(oldUsername, newUsername) {
  await store.updateTasks((tasks) => {
    for (const t of tasks) {
      if (t.assignedTo === oldUsername) t.assignedTo = newUsername;
      if (t.approvedByTL === oldUsername) t.approvedByTL = newUsername;
    }
  });
  await store.updateCompletions((completions) => {
    for (const c of completions) {
      if (c.username === oldUsername) c.username = newUsername;
      if (c.approvedByTL === oldUsername) c.approvedByTL = newUsername;
    }
  });
}

// Shared by inviteUser (new invite) and resendInvite (same email, fresh
// token) — generates a new token, atomically (re)writes the invite record,
// and emails the onboarding link. The record itself is created/updated
// inside store.updateInvites so it can't race with a concurrent revoke,
// resend, or accept of the same invite.
async function createAndSendInvite({ email, role, existingInviteId }) {
  const rawToken = generateInviteToken();
  const tokenHash = hashInviteToken(rawToken);
  const createdAt = new Date().toISOString();
  const expiresAt = new Date(Date.now() + INVITE_EXPIRY_MS).toISOString();

  const savedInvite = await store.updateInvites((invites) => {
    if (existingInviteId) {
      const record = invites.find((i) => i.id === existingInviteId);
      if (!record) throw new GraphQLError('Invite not found', { extensions: { code: 'NOT_FOUND' } });
      record.tokenHash = tokenHash;
      record.createdAt = createdAt;
      record.expiresAt = expiresAt;
      record.acceptedAt = null;
      return { ...record };
    }
    const record = {
      id: 'inv_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
      email,
      role,
      tokenHash,
      createdAt,
      expiresAt,
      acceptedAt: null,
    };
    invites.push(record);
    return { ...record };
  });

  const onboardingUrl = `${config.frontendUrl}/onboard?token=${rawToken}`;
  const devPreviewUrl = usingConsoleFallback() ? onboardingUrl : null;
  await sendInviteEmail({ to: email, role, onboardingUrl });

  return { id: savedInvite.id, email, role, expiresAt, devPreviewUrl };
}

// Mutates `invites` in place, throwing if the token doesn't resolve to a
// usable invite. Only ever called from inside a store.updateInvites
// mutator, so the check always runs against the freshest data.
function findValidInviteByToken(invites, token) {
  const tokenHash = hashInviteToken(token);
  const invite = invites.find((i) => i.tokenHash === tokenHash);
  if (!invite) {
    throw new GraphQLError('This invite link is invalid.', { extensions: { code: 'NOT_FOUND' } });
  }
  if (invite.acceptedAt) {
    throw new GraphQLError('This invite has already been used.', { extensions: { code: 'CONFLICT' } });
  }
  if (new Date(invite.expiresAt).getTime() < Date.now()) {
    throw new GraphQLError('This invite link has expired. Ask your admin to resend it.', { extensions: { code: 'CONFLICT' } });
  }
  return invite;
}

export const resolvers = {
  // --- Field resolvers -----------------------------------------------
  // These only run when a query actually selects assignedToName /
  // approvedByName — the whole point of GraphQL's field-level execution:
  // a query that never asks for these never pays the lookup cost.
  Task: {
    assignedToName: (task, _args, ctx) => nameFor(ctx, task.assignedTo),
    approvedByName: (task, _args, ctx) => nameFor(ctx, task.approvedByTL),
  },

  // --- Queries ---------------------------------------------------------
  Query: {
    me: (_parent, _args, ctx) => publicUser(ctx.user),

    publicConfig: () => ({
      googleSignInEnabled: !!config.googleClientId,
      googleClientId: config.googleClientId || null,
    }),

    users: async (_parent, _args, ctx) => {
      authorizeRoleOrApiKey(ctx, ['admin', 'tl'], 'read_users');
      const users = await store.getUsers();
      return users.map(publicUser);
    },

    allTasks: async (_parent, _args, ctx) => {
      authorizeRoleOrApiKey(ctx, ['admin'], 'read_tasks');
      return store.getTasks();
    },

    completions: async (_parent, _args, ctx) => {
      authorizeRoleOrApiKey(ctx, ['admin', 'tl'], 'read_completions');
      const completions = await store.getCompletions();
      if (ctx.user && ctx.user.role === 'tl') {
        return completions.filter((c) => c.approvedByTL === ctx.user.username);
      }
      return completions;
    },

    pendingInvites: async (_parent, _args, ctx) => {
      requireRole(ctx, 'admin');
      const invites = await store.getInvites();
      return invites.filter((i) => !i.acceptedAt);
    },

    apiKeys: async (_parent, _args, ctx) => {
      requireRole(ctx, 'admin');
      const keys = await store.getApiKeys();
      // keyHash never leaves the server — the schema's ApiKey type doesn't
      // even declare a field for it, but stripping it here too means a
      // future schema change can't accidentally expose it.
      return keys.map(({ keyHash, ...rest }) => rest);
    },

    inviteInfo: async (_parent, { token }) => {
      const invites = await store.getInvites();
      const invite = findValidInviteByToken(invites, token);
      return { email: invite.email, role: invite.role };
    },

    myTasks: async (_parent, _args, ctx) => {
      const user = requireAuth(ctx);
      const tasks = await store.getTasks();
      return tasks.filter((t) => t.assignedTo === user.username);
    },

    pendingApproval: async (_parent, _args, ctx) => {
      requireRole(ctx, 'tl');
      const tasks = await store.getTasks();
      return tasks.filter((t) => t.status === 'pending_approval');
    },

    approvedByMe: async (_parent, _args, ctx) => {
      const user = requireRole(ctx, 'tl');
      const tasks = await store.getTasks();
      return tasks.filter((t) => t.approvedByTL === user.username);
    },

    auditLog: async (_parent, { limit, username }, ctx) => {
      const current = requireRole(ctx, 'admin', 'tl');
      const capped = Math.min(Math.max(limit || 100, 1), 500);
      const log = await store.getAuditLog();
      const isEmployeeTaskEntry = (e) => e.actorRole === 'user' && EMPLOYEE_TASK_ACTIONS.includes(e.action);

      let filtered;
      if (current.role === 'tl') {
        // TLs see exactly one thing: employees starting, submitting, and
        // completing tasks. Not logins, not profile/password changes, not
        // admin or other-TL activity.
        filtered = log.filter(isEmployeeTaskEntry);
      } else {
        // Admins see everything *except* employee task actions, since
        // those now live exclusively on the TL dashboard above. Employee
        // logins/logouts/profile/password/invite-acceptance still show up
        // here, along with every admin and TL action (including TL's own
        // approvals and admin's imports/reassigns).
        filtered = log.filter((e) => !isEmployeeTaskEntry(e));
      }
      if (username) {
        filtered = filtered.filter((e) => e.actorUsername === username);
      }
      return filtered.slice(-capped).reverse();
    },
  },

  // --- Mutations ---------------------------------------------------------
  Mutation: {
    login: async (_parent, { username, password }, ctx) => {
      const ip = (ctx.req && ctx.req.ip) || 'unknown';
      if (await isLoginLocked(ip, username)) {
        const mins = await remainingLockoutMinutes(ip, username);
        await logRaw(ctx, {
          actorUsername: username,
          action: 'auth.login_rate_limited',
          summary: `Login temporarily blocked for "${username}" after repeated failures (${mins}m remaining)`,
        });
        throw new GraphQLError(`Too many failed attempts. Try again in about ${mins} minute(s).`, {
          extensions: { code: 'RATE_LIMITED' },
        });
      }

      const users = await store.getUsers();
      const user = users.find((u) => u.username.toLowerCase() === username.toLowerCase());
      if (!user || !(await comparePassword(password, user.passwordHash))) {
        await recordFailedLogin(ip, username);
        await logRaw(ctx, {
          actorUsername: username,
          action: 'auth.login_failed',
          summary: `Failed login attempt for "${username}"`,
        });
        throw new GraphQLError('Incorrect username or password.', { extensions: { code: 'UNAUTHENTICATED' } });
      }
      await clearLoginAttempts(ip, username);
      setAuthCookie(ctx.res, user.username);
      await logRaw(ctx, {
        actorUsername: user.username,
        actorRole: user.role,
        action: 'auth.login',
        summary: `${user.username} logged in`,
      });
      return publicUser(user);
    },

    loginWithGoogle: async (_parent, { idToken }, ctx) => {
      if (!googleClient) {
        throw new GraphQLError('Google sign-in is not configured on this server.', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      let payload;
      try {
        const ticket = await googleClient.verifyIdToken({ idToken, audience: config.googleClientId });
        payload = ticket.getPayload();
      } catch (e) {
        throw new GraphQLError('Could not verify that Google sign-in — please try again.', {
          extensions: { code: 'UNAUTHENTICATED' },
        });
      }
      const email = (payload && payload.email || '').toLowerCase();
      if (!email || !payload.email_verified) {
        throw new GraphQLError('Your Google account email is not verified.', { extensions: { code: 'UNAUTHENTICATED' } });
      }

      const users = await store.getUsers();
      const user = users.find((u) => (u.email || '').toLowerCase() === email);
      if (!user) {
        // Deliberately does not create an account — this app is
        // invite-only, and Google sign-in authenticates an *existing*
        // person, it doesn't replace the admin-controlled onboarding flow.
        await logRaw(ctx, {
          actorUsername: email,
          action: 'auth.login_failed',
          summary: `Google sign-in attempted for "${email}" — no matching account`,
        });
        throw new GraphQLError('No account found for that Google email. Ask your admin to invite you first.', {
          extensions: { code: 'UNAUTHENTICATED' },
        });
      }

      setAuthCookie(ctx.res, user.username);
      await logRaw(ctx, {
        actorUsername: user.username,
        actorRole: user.role,
        action: 'auth.login',
        summary: `${user.username} logged in with Google`,
        metadata: { method: 'google' },
      });
      return publicUser(user);
    },

    logout: async (_parent, _args, ctx) => {
      if (ctx.user) {
        await logAction(ctx, 'auth.logout', { summary: `${ctx.user.username} logged out` });
      }
      ctx.res.clearCookie('token');
      return true;
    },

    inviteUser: async (_parent, { email, role }, ctx) => {
      requireRole(ctx, 'admin');
      if (role === 'admin') {
        throw new GraphQLError('Cannot invite an admin account', { extensions: { code: 'FORBIDDEN' } });
      }
      const normalizedEmail = String(email).trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
        throw new GraphQLError('Enter a valid email address', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const users = await store.getUsers();
      if (users.some((u) => (u.email || '').toLowerCase() === normalizedEmail)) {
        throw new GraphQLError('That email is already registered', { extensions: { code: 'CONFLICT' } });
      }
      const now = Date.now();
      const invites = await store.getInvites();
      const alreadyPending = invites.some(
        (i) => i.email.toLowerCase() === normalizedEmail && !i.acceptedAt && new Date(i.expiresAt).getTime() > now
      );
      if (alreadyPending) {
        throw new GraphQLError('An invite is already pending for that email — resend or revoke it instead', {
          extensions: { code: 'CONFLICT' },
        });
      }
      const result = await createAndSendInvite({ email: normalizedEmail, role });
      await logAction(ctx, 'invite.sent', {
        targetType: 'invite',
        targetId: result.id,
        summary: `${ctx.user.username} invited ${normalizedEmail} as ${role}`,
      });
      return result;
    },

    resendInvite: async (_parent, { id }, ctx) => {
      requireRole(ctx, 'admin');
      const invites = await store.getInvites();
      const invite = invites.find((i) => i.id === id);
      if (!invite || invite.acceptedAt) {
        throw new GraphQLError('Invite not found', { extensions: { code: 'NOT_FOUND' } });
      }
      const result = await createAndSendInvite({ email: invite.email, role: invite.role, existingInviteId: id });
      await logAction(ctx, 'invite.resent', {
        targetType: 'invite',
        targetId: id,
        summary: `${ctx.user.username} resent the invite to ${invite.email}`,
      });
      return result;
    },

    revokeInvite: async (_parent, { id }, ctx) => {
      requireRole(ctx, 'admin');
      const revoked = await store.updateInvites((invites) => {
        const idx = invites.findIndex((i) => i.id === id);
        if (idx === -1) return null;
        const [removed] = invites.splice(idx, 1);
        return removed;
      });
      if (revoked) {
        await logAction(ctx, 'invite.revoked', {
          targetType: 'invite',
          targetId: id,
          summary: `${ctx.user.username} revoked the invite to ${revoked.email}`,
        });
      }
      return true;
    },

    acceptInvite: async (_parent, { token, username, password, fullName, employeeNumber }, ctx) => {
      const uname = sanitizeUsername(username);
      const cleanFullName = sanitizeText(fullName, 100);
      const cleanEmployeeNumber = sanitizeText(employeeNumber, 50);
      if (!uname) throw new GraphQLError('Choose a username', { extensions: { code: 'BAD_USER_INPUT' } });
      if (!password || password.length < 8) {
        throw new GraphQLError('Use a password with at least 8 characters', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (!cleanFullName || !cleanEmployeeNumber) {
        throw new GraphQLError('Full name and employee number are required', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      // Claim the invite atomically first — this is what stops two
      // concurrent submits of the same link (e.g. a double-click, or
      // someone opening the link in two tabs) from both succeeding and
      // creating two accounts off one invite.
      const invite = await store.updateInvites((invites) => {
        const found = findValidInviteByToken(invites, token);
        found.acceptedAt = new Date().toISOString();
        return { ...found };
      });

      const passwordHash = await hashPassword(password);
      let newUser;
      try {
        newUser = await store.updateUsers((users) => {
          if (users.some((u) => u.username.toLowerCase() === uname.toLowerCase())) {
            throw new GraphQLError('That username is taken', { extensions: { code: 'CONFLICT' } });
          }
          if (users.some((u) => (u.employeeNumber || '').toLowerCase() === cleanEmployeeNumber.toLowerCase())) {
            throw new GraphQLError('That employee number is already in use', { extensions: { code: 'CONFLICT' } });
          }
          const u = {
            username: uname,
            passwordHash,
            role: invite.role,
            createdAt: new Date().toISOString(),
            fullName: cleanFullName,
            employeeNumber: cleanEmployeeNumber,
            email: invite.email,
            profileComplete: true,
            onLeave: false,
          };
          users.push(u);
          return { ...u };
        });
      } catch (err) {
        // The chosen username/employee number was rejected — un-claim the
        // invite so the same link still works if they try again.
        await store.updateInvites((invites) => {
          const rec = invites.find((i) => i.id === invite.id);
          if (rec) rec.acceptedAt = null;
        });
        throw err;
      }

      setAuthCookie(ctx.res, newUser.username);
      await logRaw(ctx, {
        actorUsername: newUser.username,
        actorRole: newUser.role,
        action: 'invite.accepted',
        targetType: 'user',
        targetId: newUser.username,
        summary: `${newUser.username} (${newUser.fullName}) completed onboarding as ${newUser.role}`,
      });
      return publicUser(newUser);
    },

    resetPassword: async (_parent, { username }, ctx) => {
      requireRole(ctx, 'admin');
      const password = genTempPassword();
      const passwordHash = await hashPassword(password);
      const updated = await store.updateUsers((users) => {
        const user = users.find((u) => u.username === username);
        if (!user) throw new GraphQLError('User not found', { extensions: { code: 'NOT_FOUND' } });
        user.passwordHash = passwordHash;
        return user;
      });
      await logAction(ctx, 'user.password_reset', {
        targetType: 'user',
        targetId: updated.username,
        summary: `${ctx.user.username} generated a new temporary password for ${updated.username}`,
      });
      return { username: updated.username, password };
    },

    setUserPassword: async (_parent, { username, newPassword }, ctx) => {
      requireRole(ctx, 'admin');
      if (!newPassword || newPassword.length < 8) {
        throw new GraphQLError('Use at least 8 characters', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const passwordHash = await hashPassword(newPassword);
      const updated = await store.updateUsers((users) => {
        const user = users.find((u) => u.username === username);
        if (!user) throw new GraphQLError('User not found', { extensions: { code: 'NOT_FOUND' } });
        user.passwordHash = passwordHash;
        return user;
      });
      await logAction(ctx, 'user.password_set', {
        targetType: 'user',
        targetId: updated.username,
        summary: `${ctx.user.username} set a new password for ${updated.username}`,
      });
      return true;
    },

    changeUsername: async (_parent, { username, newUsername }, ctx) => {
      requireRole(ctx, 'admin');
      const oldUsername = username;
      const trimmedNew = sanitizeUsername(newUsername);
      if (!trimmedNew) {
        throw new GraphQLError('Enter a new username', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (trimmedNew.toLowerCase() === oldUsername.toLowerCase()) {
        throw new GraphQLError('That is already their username', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      const updated = await store.updateUsers((users) => {
        const target = users.find((u) => u.username === oldUsername);
        if (!target) throw new GraphQLError('User not found', { extensions: { code: 'NOT_FOUND' } });
        if (target.role === 'admin') {
          throw new GraphQLError('Admin usernames cannot be changed here', { extensions: { code: 'FORBIDDEN' } });
        }
        if (users.some((u) => u.username !== oldUsername && u.username.toLowerCase() === trimmedNew.toLowerCase())) {
          throw new GraphQLError('That username is taken', { extensions: { code: 'CONFLICT' } });
        }
        target.username = trimmedNew;
        return { ...target };
      });

      await cascadeUsernameRename(oldUsername, trimmedNew);

      await logAction(ctx, 'user.username_changed', {
        targetType: 'user',
        targetId: trimmedNew,
        summary: `${ctx.user.username} renamed ${oldUsername} to ${trimmedNew}`,
        metadata: { oldUsername, newUsername: trimmedNew },
      });
      return publicUser(updated);
    },

    changeMyUsername: async (_parent, { newUsername }, ctx) => {
      const current = requireAuth(ctx);
      const oldUsername = current.username;
      const trimmedNew = sanitizeUsername(newUsername);
      if (!trimmedNew) {
        throw new GraphQLError('Enter a new username', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      if (trimmedNew.toLowerCase() === oldUsername.toLowerCase()) {
        throw new GraphQLError('That is already your username', { extensions: { code: 'BAD_USER_INPUT' } });
      }

      const updated = await store.updateUsers((users) => {
        const target = users.find((u) => u.username === oldUsername);
        if (!target) throw new GraphQLError('User not found', { extensions: { code: 'NOT_FOUND' } });
        if (users.some((u) => u.username !== oldUsername && u.username.toLowerCase() === trimmedNew.toLowerCase())) {
          throw new GraphQLError('That username is taken', { extensions: { code: 'CONFLICT' } });
        }
        target.username = trimmedNew;
        return { ...target };
      });

      await cascadeUsernameRename(oldUsername, trimmedNew);

      // Unlike admin renaming someone else, this IS that person's own
      // session — refresh the auth cookie to the new username so they
      // stay logged in instead of getting signed out mid-change.
      setAuthCookie(ctx.res, trimmedNew);

      await logAction(ctx, 'user.username_changed', {
        targetType: 'user',
        targetId: trimmedNew,
        summary: `${oldUsername} changed their own username to ${trimmedNew}`,
        metadata: { oldUsername, newUsername: trimmedNew, selfService: true },
      });
      return publicUser(updated);
    },

    setMyStatus: async (_parent, { onLeave }, ctx) => {
      const current = requireAuth(ctx);
      const updated = await store.updateUsers((users) => {
        const user = users.find((u) => u.username === current.username);
        if (!user) throw new GraphQLError('User not found', { extensions: { code: 'NOT_FOUND' } });
        user.onLeave = onLeave;
        return { ...user };
      });
      await logAction(ctx, onLeave ? 'user.leave_started' : 'user.leave_ended', {
        targetType: 'user',
        targetId: current.username,
        summary: `${current.username} marked themselves as ${onLeave ? 'on leave' : 'available'}`,
      });
      return publicUser(updated);
    },

    removeUser: async (_parent, { username }, ctx) => {
      requireRole(ctx, 'admin');
      await store.updateUsers((users) => {
        const idx = users.findIndex((u) => u.username === username);
        if (idx !== -1) users.splice(idx, 1);
      });
      await logAction(ctx, 'user.removed', {
        targetType: 'user',
        targetId: username,
        summary: `${ctx.user.username} removed ${username}`,
      });
      return true;
    },

    createApiKey: async (_parent, { name, scopes }, ctx) => {
      requireRole(ctx, 'admin');
      const cleanName = sanitizeText(name, 80);
      if (!cleanName) throw new GraphQLError('Enter a name for this key', { extensions: { code: 'BAD_USER_INPUT' } });
      if (!scopes.length) throw new GraphQLError('Select at least one permission', { extensions: { code: 'BAD_USER_INPUT' } });

      const rawKey = generateApiKey();
      const record = {
        id: 'key_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
        name: cleanName,
        keyHash: hashApiKey(rawKey),
        scopes,
        createdAt: new Date().toISOString(),
        createdBy: ctx.user.username,
        lastUsedAt: null,
        revoked: false,
      };
      await store.updateApiKeys((keys) => {
        keys.push(record);
      });
      await logAction(ctx, 'apikey.created', {
        targetType: 'apiKey',
        targetId: record.id,
        summary: `${ctx.user.username} created API key "${cleanName}" (${scopes.join(', ')})`,
        metadata: { scopes },
      });
      // The raw key is only ever returned here, once — only its hash is
      // stored, same reasoning as invite tokens and password hashes.
      return { id: record.id, name: record.name, key: rawKey, scopes: record.scopes };
    },

    revokeApiKey: async (_parent, { id }, ctx) => {
      requireRole(ctx, 'admin');
      const revoked = await store.updateApiKeys((keys) => {
        const rec = keys.find((k) => k.id === id);
        if (!rec) throw new GraphQLError('API key not found', { extensions: { code: 'NOT_FOUND' } });
        rec.revoked = true;
        return { ...rec };
      });
      await logAction(ctx, 'apikey.revoked', {
        targetType: 'apiKey',
        targetId: id,
        summary: `${ctx.user.username} revoked API key "${revoked.name}"`,
      });
      return true;
    },

    saveProfile: async (_parent, { fullName, employeeNumber, email }, ctx) => {
      const current = requireAuth(ctx);
      const cleanFullName = sanitizeText(fullName, 100);
      const cleanEmployeeNumber = sanitizeText(employeeNumber, 50);
      const cleanEmail = sanitizeText(email, 200);
      const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail);
      if (!cleanFullName || !cleanEmployeeNumber || !okEmail) {
        throw new GraphQLError('Full name, employee number, and a valid email are required', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }
      const updated = await store.updateUsers((users) => {
        const dupe = users.some(
          (u) => u.username !== current.username && (u.employeeNumber || '').toLowerCase() === cleanEmployeeNumber.toLowerCase()
        );
        if (dupe) {
          throw new GraphQLError('That employee number is already in use', { extensions: { code: 'CONFLICT' } });
        }
        const user = users.find((u) => u.username === current.username);
        user.fullName = cleanFullName;
        user.employeeNumber = cleanEmployeeNumber;
        user.email = cleanEmail;
        user.profileComplete = true;
        return { ...user };
      });
      await logAction(ctx, 'user.profile_saved', {
        targetType: 'user',
        targetId: current.username,
        summary: `${current.username} updated their profile`,
      });
      return publicUser(updated);
    },

    changePassword: async (_parent, { newPassword }, ctx) => {
      const current = requireAuth(ctx);
      if (!newPassword || newPassword.length < 8) {
        throw new GraphQLError('Use at least 8 characters', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      const passwordHash = await hashPassword(newPassword);
      await store.updateUsers((users) => {
        const user = users.find((u) => u.username === current.username);
        user.passwordHash = passwordHash;
      });
      await logAction(ctx, 'user.password_changed', {
        targetType: 'user',
        targetId: current.username,
        summary: `${current.username} changed their own password`,
      });
      return true;
    },

    importTasks: async (_parent, { rows }, ctx) => {
      authorizeRoleOrApiKey(ctx, ['admin', 'tl'], 'import_tasks');
      if (!rows.length) throw new GraphQLError('No rows to import', { extensions: { code: 'BAD_USER_INPUT' } });

      const users = await store.getUsers();
      const cleanedRows = rows
        .map((r) => ({
          name: sanitizeText(r && r.name, 150),
          procoreNumber: sanitizeText(r && r.procoreNumber, 50),
          employeeNumber: sanitizeText(r && r.employeeNumber, 50),
        }))
        // Re-check after sanitizing, not just on the raw input — a name
        // that was only HTML/control characters (e.g. "<script>") would
        // pass an on-the-raw-value check but end up empty once cleaned.
        .filter((r) => r.name);

      const newTasks = cleanedRows.map((r) => {
        const match = users.find(
          (u) => u.role === 'user' && !u.onLeave && (u.employeeNumber || '').toLowerCase() === r.employeeNumber.toLowerCase()
        );
        return {
          id: 't_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7),
          name: r.name,
          procoreNumber: r.procoreNumber,
          assignedTo: match ? match.username : '',
          status: 'assigned',
          amount: null,
          successfulConversion: null,
          approvedByTL: null,
          approvedAt: null,
          addedToGCPay: false,
          lienReleaseSigned: false,
          paidByCreditCard: false,
          paidByCheck: false,
          startedAt: null,
          submittedAt: null,
          completedAt: null,
          durationMs: null,
          uploadedAt: new Date().toISOString(),
          pausedAt: null,
          currentBreakType: null,
          totalPausedMs: 0,
        };
      });

      await store.updateTasks((tasks) => {
        tasks.push(...newTasks);
      });

      const matched = newTasks.filter((t) => t.assignedTo).length;
      await logAction(ctx, 'task.imported', {
        summary: `${actorLabel(ctx)} imported ${newTasks.length} task(s) (${matched} matched to an employee)`,
        metadata: { imported: newTasks.length, matched },
      });
      return { imported: newTasks.length, matched };
    },

    reassignTask: async (_parent, { id, username }, ctx) => {
      requireRole(ctx, 'admin');
      if (username) {
        const users = await store.getUsers();
        const target = users.find((u) => u.username === username);
        if (target && target.onLeave) {
          throw new GraphQLError('That employee is currently on leave', { extensions: { code: 'CONFLICT' } });
        }
      }
      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t) throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        if (LOCKED_STATUSES.includes(t.status)) {
          throw new GraphQLError('Task is locked', { extensions: { code: 'CONFLICT' } });
        }
        t.assignedTo = username || '';
        return { ...t };
      });
      await logAction(ctx, 'task.reassigned', {
        targetType: 'task',
        targetId: id,
        summary: `${ctx.user.username} reassigned "${updated.name}" to ${username || 'unassigned'}`,
      });
      return true;
    },

    deleteTask: async (_parent, { id }, ctx) => {
      requireRole(ctx, 'admin');
      const deleted = await store.updateTasks((tasks) => {
        const idx = tasks.findIndex((x) => x.id === id);
        if (idx === -1) return null;
        if (LOCKED_STATUSES.includes(tasks[idx].status)) {
          throw new GraphQLError('Task is locked', { extensions: { code: 'CONFLICT' } });
        }
        const [removed] = tasks.splice(idx, 1);
        return removed;
      });
      if (deleted) {
        await logAction(ctx, 'task.deleted', {
          targetType: 'task',
          targetId: id,
          summary: `${ctx.user.username} deleted "${deleted.name}"`,
        });
      }
      return true;
    },

    startTask: async (_parent, { id }, ctx) => {
      const current = requireAuth(ctx);
      // The whole "no other active task" check plus the status flip happens
      // inside one lock over tasks.json — this is exactly the scenario that
      // motivated this rewrite: without it, two rapid start attempts (a
      // double-click, or two browser tabs) could both pass the "no active
      // task" check before either one's write landed, and both would end up
      // "active" at once.
      const updated = await store.updateTasks((tasks) => {
        const alreadyActive = tasks.find((t) => t.assignedTo === current.username && LOCKED_STATUSES.includes(t.status));
        if (alreadyActive) {
          throw new GraphQLError('You already have an active task', { extensions: { code: 'CONFLICT' } });
        }
        const t = tasks.find((x) => x.id === id);
        if (!t || t.assignedTo !== current.username) {
          throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (t.status !== 'assigned') {
          throw new GraphQLError('Task already started', { extensions: { code: 'CONFLICT' } });
        }
        t.status = 'in_progress';
        t.startedAt = new Date().toISOString();
        return { ...t };
      });
      await logAction(ctx, 'task.started', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} started "${updated.name}"`,
      });
      return updated;
    },

    pauseTask: async (_parent, { id, breakType }, ctx) => {
      const current = requireAuth(ctx);
      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t || t.assignedTo !== current.username) {
          throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (!['in_progress', 'approved'].includes(t.status)) {
          throw new GraphQLError('This task cannot be paused right now', { extensions: { code: 'CONFLICT' } });
        }
        if (t.pausedAt) {
          throw new GraphQLError('Task is already paused', { extensions: { code: 'CONFLICT' } });
        }
        t.pausedAt = new Date().toISOString();
        t.currentBreakType = breakType;
        return { ...t };
      });
      await logAction(ctx, 'task.paused', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} paused "${updated.name}" for a ${breakType}`,
        metadata: { breakType },
      });
      return updated;
    },

    resumeTask: async (_parent, { id }, ctx) => {
      const current = requireAuth(ctx);
      let pauseDurationMs = 0;
      let breakType = null;
      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t || t.assignedTo !== current.username) {
          throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (!t.pausedAt) {
          throw new GraphQLError('Task is not paused', { extensions: { code: 'CONFLICT' } });
        }
        pauseDurationMs = Date.now() - new Date(t.pausedAt).getTime();
        breakType = t.currentBreakType;
        t.totalPausedMs = (t.totalPausedMs || 0) + pauseDurationMs;
        t.pausedAt = null;
        t.currentBreakType = null;
        return { ...t };
      });
      await logAction(ctx, 'task.resumed', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} resumed "${updated.name}" after a ${breakType} (${Math.round(pauseDurationMs / 1000)}s)`,
        metadata: { breakType, pauseDurationMs },
      });
      return updated;
    },

    submitStage1: async (_parent, { id, amount, successfulConversion }, ctx) => {
      const current = requireAuth(ctx);
      if (amount < 0) {
        throw new GraphQLError('Amount and successful conversion are required', { extensions: { code: 'BAD_USER_INPUT' } });
      }
      // Checked once, outside the tasks lock, since it reads a different
      // file (users.json). A TL's leave status flipping in the instant
      // between this check and the write below is an acceptable, harmless
      // race for this feature — worst case the auto-pause is a beat late.
      const allUsers = await ctx.getUsersCached();
      const tls = allUsers.filter((u) => u.role === 'tl');
      const allTLsOnLeave = tls.length > 0 && tls.every((u) => u.onLeave);

      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t || t.assignedTo !== current.username) {
          throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (t.status !== 'in_progress') {
          throw new GraphQLError('Task is not awaiting stage 1', { extensions: { code: 'CONFLICT' } });
        }
        if (t.pausedAt) {
          throw new GraphQLError('Resume the task before submitting', { extensions: { code: 'CONFLICT' } });
        }
        t.amount = amount;
        t.successfulConversion = successfulConversion;
        t.status = 'pending_approval';
        t.submittedAt = new Date().toISOString();
        // No one is available to review it — pause the clock the same way
        // an employee-taken break does, using a system-driven break type
        // instead of one the employee picked. approveTask below is the
        // only thing that can clear this, so it can't get stuck paused
        // once a TL actually returns and reviews it.
        if (allTLsOnLeave) {
          t.pausedAt = t.submittedAt;
          t.currentBreakType = 'tl_leave';
        }
        return { ...t };
      });
      await logAction(ctx, 'task.stage1_submitted', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} submitted "${updated.name}" for TL approval`,
        metadata: { amount, successfulConversion, autoPausedForTLLeave: allTLsOnLeave },
      });
      return updated;
    },

    approveTask: async (_parent, { id }, ctx) => {
      const current = requireRole(ctx, 'tl');
      // Same idea as startTask: the "is this still pending?" check and the
      // status flip to "approved" happen inside one lock, so two team leads
      // (or one TL clicking twice) can't both approve the same task.
      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t || t.status !== 'pending_approval') {
          throw new GraphQLError('Task is not awaiting approval', { extensions: { code: 'CONFLICT' } });
        }
        // If this was auto-paused because every TL was on leave, someone
        // (this TL) is now actually reviewing it — resume the clock as
        // part of approving, the same way an employee resuming a break
        // would, so the wait time while no one was available doesn't
        // count against the tracked duration.
        if (t.pausedAt && t.currentBreakType === 'tl_leave') {
          const pauseDurationMs = Date.now() - new Date(t.pausedAt).getTime();
          t.totalPausedMs = (t.totalPausedMs || 0) + pauseDurationMs;
          t.pausedAt = null;
          t.currentBreakType = null;
        }
        t.status = 'approved';
        t.approvedByTL = current.username;
        t.approvedAt = new Date().toISOString();
        return { ...t };
      });
      await logAction(ctx, 'task.approved', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} approved "${updated.name}"`,
      });
      return updated;
    },

    submitStage2: async (_parent, { id, addedToGCPay, lienReleaseSigned, paidByCreditCard, paidByCheck }, ctx) => {
      const current = requireAuth(ctx);
      const valid = addedToGCPay && lienReleaseSigned && (paidByCreditCard || paidByCheck);
      if (!valid) {
        throw new GraphQLError('GCPay, lien release, and at least one payment method are required', {
          extensions: { code: 'BAD_USER_INPUT' },
        });
      }

      const updated = await store.updateTasks((tasks) => {
        const t = tasks.find((x) => x.id === id);
        if (!t || t.assignedTo !== current.username) {
          throw new GraphQLError('Task not found', { extensions: { code: 'NOT_FOUND' } });
        }
        if (t.status !== 'approved') {
          throw new GraphQLError('Task is not awaiting final steps', { extensions: { code: 'CONFLICT' } });
        }
        if (t.pausedAt) {
          throw new GraphQLError('Resume the task before finishing', { extensions: { code: 'CONFLICT' } });
        }
        const completedAt = new Date().toISOString();
        // Time spent on breaks doesn't count as time worked.
        const durationMs = new Date(completedAt).getTime() - new Date(t.startedAt).getTime() - (t.totalPausedMs || 0);
        t.addedToGCPay = true;
        t.lienReleaseSigned = true;
        t.paidByCreditCard = !!paidByCreditCard;
        t.paidByCheck = !!paidByCheck;
        t.status = 'completed';
        t.completedAt = completedAt;
        t.durationMs = durationMs;
        return { ...t };
      });

      await store.updateCompletions((completions) => {
        completions.push({
          taskId: updated.id,
          taskName: updated.name,
          procoreNumber: updated.procoreNumber,
          username: current.username,
          amount: updated.amount,
          successfulConversion: updated.successfulConversion,
          approvedByTL: updated.approvedByTL,
          addedToGCPay: updated.addedToGCPay,
          lienReleaseSigned: updated.lienReleaseSigned,
          paidByCreditCard: updated.paidByCreditCard,
          paidByCheck: updated.paidByCheck,
          startedAt: updated.startedAt,
          completedAt: updated.completedAt,
          durationMs: updated.durationMs,
        });
      });

      await logAction(ctx, 'task.completed', {
        targetType: 'task',
        targetId: id,
        summary: `${current.username} completed "${updated.name}" in ${Math.round(updated.durationMs / 1000)}s`,
      });
      return updated;
    },
  },
};
