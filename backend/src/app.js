import express from 'express';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import rateLimit from 'express-rate-limit';
import { ApolloServer } from '@apollo/server';
import { expressMiddleware } from '@apollo/server/express4';
import { config } from './config.js';
import { store } from './store.js';
import { hashPassword } from './utils/password.js';
import { typeDefs } from './graphql/typeDefs.js';
import { resolvers } from './graphql/resolvers.js';
import { buildContext } from './graphql/context.js';

// Deliberately separate from server.js/api/index.js — this file only
// *builds* the app, it never calls .listen(). That split is what lets the
// exact same Express + Apollo setup run two different ways from the same
// code: as a traditional long-lived process (server.js, for Docker/local
// dev) or as a Vercel serverless function (api/index.js, invoked fresh —
// or on a reused warm instance — per request, never "running" the way a
// `.listen()` process does).
export async function createApp() {
  const app = express();
  // Behind a reverse proxy (nginx in Docker, or Vercel's own edge network),
  // requests arrive from the proxy's IP, not the real client — without
  // this, req.ip would always show the proxy's address instead of the
  // real one that ends up in the audit log, the rate limiter, and the IP
  // allowlist. Locally (Vite dev proxy or hitting :4000 directly) this has
  // no effect either way.
  app.set('trust proxy', true);
  app.use(cookieParser());

  // CORS: an explicit allowlist (config.allowedOrigins), not "reflect
  // whatever origin asked." Requests with no Origin header at all
  // (server-to-server calls, curl, the health check) are let through
  // regardless — CORS is a browser-enforced mechanism, so there's nothing
  // to check without a browser-supplied Origin, and blocking those
  // wouldn't add security, just break tooling.
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
        callback(new Error('Not allowed by CORS: ' + origin));
      },
      credentials: true,
    })
  );
  // Without this, a rejected origin falls through to Express's default
  // error handler and comes back as an opaque 500 — functionally still
  // blocked (no Access-Control-Allow-Origin header means the browser
  // refuses the response either way), but this makes the rejection
  // explicit rather than looking like a server bug in logs.
  app.use((err, req, res, next) => {
    if (err && err.message && err.message.startsWith('Not allowed by CORS')) {
      return res.status(403).json({ errors: [{ message: 'This origin is not allowed to access this API.' }] });
    }
    next(err);
  });

  // IP allowlist — a no-op unless IP_ALLOWLIST is set (see config.js). Runs
  // before rate limiting and GraphQL, so a disallowed IP never reaches
  // either.
  function ipAllowlistMiddleware(req, res, next) {
    if (!config.ipAllowlist.length) return next();
    if (config.ipAllowlist.includes(req.ip)) return next();
    res.status(403).json({ errors: [{ message: 'Access denied for this IP address.' }] });
  }

  // Broad rate limit across all GraphQL traffic — generic abuse/scraping
  // protection. Login brute-force protection is separate and much
  // stricter (utils/loginRateLimit.js, enforced inside the login resolver
  // itself, per IP+username, and backed by the database so it's
  // consistent across serverless instances) — one shared limit across
  // every operation would either be too loose to actually stop password
  // guessing, or too strict for normal dashboard usage.
  //
  // Caveat specific to Vercel: this limiter's counters live in each
  // instance's own memory (express-rate-limit's default store), not the
  // database — on Vercel that means the 300/5min ceiling is enforced per
  // serverless instance, not globally, so it's a softer guarantee there
  // than under Docker/a single long-lived process. Login lockout above
  // doesn't have this gap, since it's database-backed specifically because
  // brute-force protection matters more than general throttling.
  const graphqlLimiter = rateLimit({
    windowMs: 5 * 60 * 1000,
    limit: 300,
    standardHeaders: true,
    legacyHeaders: false,
    message: { errors: [{ message: 'Too many requests — please slow down and try again shortly.' }] },
  });

  const apollo = new ApolloServer({ typeDefs, resolvers });
  await apollo.start();

  app.get('/api/health', (req, res) => res.json({ ok: true }));

  // Explicit 5MB cap on the request body — this is defense-in-depth, not
  // the primary control. The frontend already rejects oversized
  // spreadsheet files before ever reading them (see UploadTasksTab.jsx),
  // so this only matters for someone bypassing the UI and posting
  // directly to /graphql. Note Express's own default here is 100kb, which
  // is smaller than what a legitimate task import could need — so this is
  // also a real increase, not just a formality.
  //
  // Deliberately not scoped to a literal '/graphql' path prefix — every
  // deployment path (nginx in Docker, the Vite dev proxy, Vercel's own
  // rewrite from /graphql to this function) is already responsible for
  // only sending the right traffic here in the first place, so this app
  // doesn't need to re-check the path itself. That also sidesteps any
  // question of exactly what `req.url` looks like once Vercel's rewrite
  // has run — this handles whatever reaches it, and /api/health above,
  // registered first, already claims that one specific route before this
  // general handler ever sees it.
  app.use(
    ipAllowlistMiddleware,
    graphqlLimiter,
    express.json({ limit: '5mb' }),
    (err, req, res, next) => {
      if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ errors: [{ message: 'Request body exceeds the 5MB limit.' }] });
      }
      next(err);
    },
    expressMiddleware(apollo, { context: buildContext })
  );

  await seedAdmin();

  return app;
}

async function seedAdmin() {
  // Atomic, not a plain get-then-save — on Vercel, multiple cold-start
  // instances could conceivably hit this at once on a brand-new database;
  // whichever acquires the row lock first seeds it, and the rest see a
  // non-empty list once they get their turn and do nothing.
  await store.updateUsers(async (users) => {
    if (users.length) return;
    const passwordHash = await hashPassword(config.adminDefaultPassword);
    users.push({
      username: 'admin',
      passwordHash,
      role: 'admin',
      createdAt: new Date().toISOString(),
      fullName: 'Administrator',
      employeeNumber: '',
      email: '',
      profileComplete: true,
      onLeave: false,
    });
    console.log(
      'Seeded default admin — username: admin, password: ' +
        config.adminDefaultPassword +
        ' — change this immediately after first login.'
    );
  });
}
