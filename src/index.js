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

const app = express();
// In the Docker setup, requests arrive via the nginx container, not
// directly from the browser — without this, req.ip would always show
// nginx's internal address instead of the real client IP that ends up in
// the audit log (and now, the rate limiter and IP allowlist too).
// Locally (Vite dev proxy or hitting :4000 directly) this has no effect.
app.set('trust proxy', true);
app.use(cookieParser());

// CORS: an explicit allowlist (config.allowedOrigins), not "reflect
// whatever origin asked" — that was the previous behavior and, combined
// with credentials:true, is looser than it needs to be. Requests with no
// Origin header at all (server-to-server calls, curl, the health check)
// are let through regardless — CORS is a browser-enforced mechanism, so
// there's nothing to check without a browser-supplied Origin in the
// first place; blocking those wouldn't add security, just break tooling.
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || config.allowedOrigins.includes(origin)) return callback(null, true);
      callback(new Error('Not allowed by CORS: ' + origin));
    },
    credentials: true,
  })
);
// Without this, a rejected origin falls through to Express's default error
// handler and comes back as an opaque 500 — functionally still blocked
// (no Access-Control-Allow-Origin header means the browser refuses the
// response either way), but this makes the rejection explicit rather than
// looking like a server bug in logs.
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
// itself, per IP+username) — one shared limit across every operation
// would either be too loose to actually stop password guessing, or too
// strict for normal dashboard usage (polling, tab switching, etc).
const graphqlLimiter = rateLimit({
  windowMs: 5 * 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { errors: [{ message: 'Too many requests — please slow down and try again shortly.' }] },
});

const apollo = new ApolloServer({ typeDefs, resolvers });
await apollo.start();

// Explicit 5MB cap on the request body — this is defense-in-depth, not the
// primary control. The frontend already rejects oversized spreadsheet files
// before ever reading them (see UploadTasksTab.jsx), so this only matters
// for someone bypassing the UI and posting directly to /graphql. Note
// Express's own default here is 100kb, which is smaller than what a
// legitimate task import could need — so this is also a real increase,
// not just a formality.
app.use(
  '/graphql',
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

app.get('/api/health', (req, res) => res.json({ ok: true }));

async function seedAdmin() {
  const users = await store.getUsers();
  if (!users.length) {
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
    await store.saveUsers(users);
    console.log(
      'Seeded default admin — username: admin, password: ' +
        config.adminDefaultPassword +
        ' — change this immediately after first login.'
    );
  }
}

await seedAdmin();
app.listen(config.port, () => console.log('Backend listening on port ' + config.port + ' — GraphQL at /graphql'));
