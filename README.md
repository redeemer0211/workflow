# Workflow

An invite-only task tracker: admins upload conversion records via spreadsheet,
employees work them through a locked, two-stage flow (amount/conversion →
team-lead approval → GCPay/lien/payment checklist), and everything is timed
and logged. The API is GraphQL; the UI is deliberately plain and minimal.

Deployable two ways: as a single Vercel project (serverless, MongoDB-backed —
see [Deploying to Vercel](#deploying-to-vercel)), or via Docker Compose as a
traditional always-on Express server (same code, same database, just run
differently — see [Running with Docker](#running-with-docker)).

## Structure

```
task-tracker/
├── api/
│   └── graphql.js       Vercel serverless entry point — wraps app.js's Express
│                         app in a (req, res) handler, caches it across warm
│                         invocations. Only used by Vercel; Docker/local dev
│                         goes through backend/src/server.js instead.
├── package.json          Root-level, exists only so Vercel's function bundler
│                          can resolve backend/'s dependencies from the repo
│                          root (api/graphql.js imports backend/src/app.js).
│                          Mirrors backend/package.json's dependency list —
│                          add a new backend dependency in both places.
├── vercel.json            Rewrites /graphql → /api/graphql, and everything
│                          else that isn't /api/* → /index.html (SPA fallback,
│                          needed for e.g. /onboard?token=... links to work
│                          on a hard refresh, not just client-side nav).
│
├── backend/            Node/Express + Apollo Server (GraphQL), MongoDB persistence
│   ├── src/
│   │   ├── graphql/
│   │   │   ├── typeDefs.js      the schema (SDL) — start here to see what's queryable
│   │   │   ├── resolvers.js     Query/Mutation/Task field resolvers
│   │   │   ├── context.js       resolves the user (or API key) from the request, once per request
│   │   │   ├── authHelpers.js   requireAuth / requireRole / authorizeRoleOrApiKey / publicUser
│   │   │   └── auditLog.js      logAction / logRaw — appends to the audit log
│   │   ├── utils/       password hashing, invite tokens, email, sanitization,
│   │   │               API key generation, database-backed login rate limiting
│   │   ├── db.js        MongoDB connection, cached across warm serverless invocations
│   │   ├── store.js     data layer (get*/update* per "collection") — atomic
│   │   │               read-modify-write via MongoDB transactions; this is
│   │   │               the only file that changes if you ever swap databases
│   │   ├── config.js
│   │   ├── app.js       builds the Express + Apollo app (CORS allowlist, IP
│   │   │               allowlist, rate limiting, /graphql) but never calls
│   │   │               .listen() — shared by both entry points below
│   │   └── server.js     Docker/local-dev entry point: createApp() + .listen()
│   └── Dockerfile
│
├── frontend/            Vite + React + Tailwind
│   └── src/
│       ├── api/client.js    thin GraphQL client (fetch + query/mutation strings — no Apollo Client)
│       ├── context/         AuthContext, ToastContext
│       ├── components/      Field, Buttons, Chip, Modal, Card, Topbar, Tabs...
│       ├── screens/         LoginScreen (username/password + optional Google button),
│       │                    ProfileScreen (onboarding-gate),
│       │                    ProfileSettingsScreen (the real self-service profile page),
│       │                    AdminScreen (+6 tabs, including API keys), TLScreen (+4 tabs),
│       │                    UserScreen, ActivePanel, TaskCard
│       └── hooks/           useInterval (live timer), usePersistentState (draft persistence)
│
└── docker-compose.yml
```

## Why GraphQL here, and how to read it

Every screen in this app wants a different, specific shape of task data (the
employee dashboard doesn't need `approvedByTL`; the admin table doesn't need
the full checklist). That's the case GraphQL is built for: the client asks
for exactly the fields it needs, in one request, instead of the server
deciding a fixed shape per endpoint.

Three files are worth reading in order if you're new to it:

1. **`backend/src/graphql/typeDefs.js`** — the schema. This is the contract:
   every type, field, query, and mutation the API exposes, plus the `Role` and
   `TaskStatus` enums. Nothing exists in the API that isn't declared here.
2. **`backend/src/graphql/resolvers.js`** — the implementation. Each field in
   the schema has (or inherits) a resolver function that produces its value.
   Look at `Task.assignedToName` for a **field resolver**: it only runs when
   a query actually asks for `assignedToName`, and it's shared by every query
   that returns a `Task` — no per-endpoint "enrichment" logic needed.
3. **`frontend/src/api/client.js`** — the client side. Each `api.*` function
   is just a GraphQL query or mutation string (with variables) posted to
   `/graphql`. `TASK_FRAGMENT` and `USER_FRAGMENT` show **fragments**: a
   reusable field selection spread into multiple operations with `...TaskFields`.

To explore the schema interactively, run the backend and open
**http://localhost:4000/graphql** in a browser — Apollo's sandbox lets you
browse every type and try queries by hand (log in first via a `login`
mutation to get a session cookie, then run authenticated queries in the same
tab).

The frontend deliberately does **not** use Apollo Client or urql. It's a
20-line `fetch` wrapper. That's intentional: caching, hooks like `useQuery`,
and normalized stores are real value those libraries add later, but they can
obscure that GraphQL itself is just "send a query string, get back exactly
the JSON you asked for." Once that's second nature, swapping in Apollo Client
here would mostly mean deleting the manual `useState`/`useEffect` fetch
boilerplate in each screen and replacing it with `useQuery` — a good next
exercise.

## Roles

- **Admin** — invites employees/team leads by email, uploads task
  spreadsheets, reassigns or deletes tasks, views the completion log, and
  manages user profiles/passwords.
- **Team lead** — reviews the amount and "successful conversion" an employee
  submitted, approves it so the employee can continue. Can also upload task
  spreadsheets (Team lead → Upload tasks), same as admin — useful when a TL
  manages their own team's task list without needing full admin access.
- **Employee** — sees assigned tasks (Procore # masked until started). Starting
  a task shows a confirmation with the full task name and Procore # before
  it locks — deliberately spelled out, not just "Start this task?", so a
  mis-click is easy to catch before it happens. Once started, it locks all
  other tasks until this one is finished. Stage 1 collects Amount +
  Successful Conversion, then waits on TL approval; stage 2 (after approval)
  requires "Added to GCPay" and "Lien release signed," plus at least one of
  "Paid by credit card" / "Paid by check." At any point while actively
  working (stage 1 or stage 2, not while waiting on TL review), they can
  pause for a **Lunch**, **Break**, or **Bathroom break** — the timer
  freezes, and that time is excluded from the task's final tracked
  duration once they resume and finish.

Uploading requires read access to the team list too (to match employee
numbers to accounts), so team leads can also read `users` — but nothing
else admin-only opens up for them: `allTasks`, `completions`,
`reassignTask`, `deleteTask`, `removeUser`, `resetPassword`, and
`setUserPassword` all still require the `admin` role specifically.

## Pausing for breaks

`pauseTask(id, breakType)` / `resumeTask(id)` (both employee-only, and only
on their own task) let someone step away without the tracked time counting
against them:

- Only valid while the task is `in_progress` or `approved` — not while
  `assigned` (not started yet) or `pending_approval` (nothing to pause,
  they're just waiting on the TL). The "Take a break" button only appears
  in those two states.
- `BreakType` is `lunch`, `break`, or `bathroom` — picked from a small modal,
  not free text.
- While paused, `Task.pausedAt` is set and the frontend timer freezes at
  that instant instead of continuing to tick. `submitStage1` and
  `submitStage2` both reject the request with "Resume the task before
  submitting/finishing" if called while paused — you can't rush to
  submit around an open break.
- On resume, the elapsed break time is added to `Task.totalPausedMs`
  (a running total across every break taken on that task). The final
  `durationMs` recorded at completion is `completedAt - startedAt -
  totalPausedMs` — actual worked time, not wall-clock time including
  breaks.
- Every pause/resume is logged to the activity log same as any other task
  action (`task.paused` / `task.resumed`, with the break type and pause
  duration in `metadata`) — so it shows up on the team lead's dashboard
  alongside started/submitted/completed, not hidden anywhere.

There's a fourth, system-driven `BreakType` — `tl_leave` — covered in the
next section, since it only makes sense alongside leave status.

## Profile page and leave status

Every role has a **Profile** page now (top-right of each dashboard),
replacing what used to be separate topbar modals — one shared
`ProfileSettingsScreen` component used by all three. It has username
change, password change, and a leave-status toggle ("Mark as on leave" /
"Mark as available"), all self-service via `changeMyUsername`,
`changePassword`, and the new `setMyStatus` mutation.

`User.onLeave` is a plain boolean, self-declared — there's no separate
"PTO" vs "vacation" type, just available-or-not. What it actually *does*
differs by role:

- **Employees on leave** are greyed out (and disabled — you can't force it
  through the UI) in the admin's task-reassignment dropdown
  (`AdminAllTasksTab.jsx`), and this is enforced server-side too, not just
  hidden in the UI: `reassignTask` rejects assigning to an on-leave
  employee, and `importTasks` skips auto-matching a spreadsheet row to one
  (the row comes back unmatched, same as if the employee number didn't
  match anyone, with the upload preview showing "on leave" rather than a
  false "matched"). Someone reaching the API directly, bypassing the
  greyed-out `<option disabled>`, hits the same rejection.
- **Team leads on leave** affect task review timing specifically: when
  `submitStage1` runs and *every* TL is currently on leave, the task is
  auto-paused the same way an employee break pauses one — with
  `currentBreakType: tl_leave` instead of an employee-picked type. Unlike
  an employee break, there's no "Resume" button for this on the employee's
  side; only `approveTask` can clear it, which happens automatically the
  moment an actual TL approves (their `approvedByTL` doesn't have to be
  the one who went on leave — anyone approving clears it). This reuses the
  exact same `pausedAt`/`totalPausedMs` fields as employee breaks, so the
  final tracked duration correctly excludes review-wait time with no one
  around to review it. It's checked once, at submission time — a TL that
  goes on leave *while* a task is already sitting in `pending_approval`
  won't retroactively pause it, since there's no background job watching
  for that; only the moment of submission and the moment of approval are
  real, event-driven checks.
- **Admins on leave** just show a banner on their own dashboard — nothing
  else keys off it currently, since admin isn't a task assignee or
  approver in this app's model.

All three dashboards show an amber banner when `user.onLeave` is true,
linking back to the Profile page to turn it off.

## Draft persistence for in-progress task input

Opening the new Profile page unmounts whatever's on the dashboard behind
it — including the active task panel — which would otherwise silently
wipe out anything an employee had half-typed into the Stage 1 (Amount /
Successful Conversion) or Stage 2 (GCPay / Lien release / payment method)
form before they'd submitted it.

`frontend/src/hooks/usePersistentState.js` is a drop-in replacement for
`useState` that mirrors its value to `localStorage` under a key scoped to
that specific task's id (`ActivePanel.jsx` uses this for all six form
fields). Navigate away and back, and the draft is still there; submit
successfully, and the relevant keys are cleared immediately so a
completed task doesn't leave stale drafts sitting around. This is
deliberately plain browser `localStorage`, not a backend "drafts" table —
the data isn't real until it's actually submitted, so it only needs to
survive this browser tab's own navigation, not a different device or a
server restart.

## Invite-by-email / onboarding flow

Admin → Team → **Invite a user** now takes just an email address and a role —
no username or password to hand over. That sends an email (see "Sending
email" below) containing a link like `http://<frontend>/onboard?token=...`.
Opening it lands on a public onboarding page (`frontend/src/screens/OnboardScreen.jsx`)
where the invitee picks their own username and password and fills in their
name and employee number — all in one step. On submit they're logged in
immediately and land straight on their dashboard.

A few things worth knowing about how this works:

- The link embeds a random 256-bit token (`crypto.randomBytes(32)`); only its
  SHA-256 hash is stored (`backend/src/utils/tokens.js`) — a database leak
  doesn't hand out working invite links.
- Links expire after 7 days and are single-use (`inviteInfo`/`acceptInvite`
  both check `acceptedAt` and `expiresAt`).
- Admin can see everything outstanding under Team → **Pending invitations**,
  and **Resend** (issues a fresh token, invalidating the old link) or
  **Revoke** any of them.
- Existing accounts have two admin-side password options, both under Team →
  click a username to open their **profile**: **Reset password** (in the
  main table) generates a random temp password to hand over yourself;
  **Set a new password** (inside the profile modal) lets the admin type an
  exact password directly. Neither goes through email — a good candidate
  to unify with the same email infrastructure later if you want a proper
  "forgot password" flow.
- The same profile modal also has **Change username**. Because a
  username doubles as the reference key for a person's tasks, TL
  approvals, and completion records throughout the app, this isn't a
  simple field edit — `changeUsername` (`backend/src/graphql/resolvers.js`)
  cascades the rename across every task (`assignedTo` and `approvedByTL`)
  and completion record (`username` and `approvedByTL`) referencing the
  old username, in the same operation, so their history stays attached to
  them instead of silently orphaning. Historical audit log entries are
  deliberately left referencing the old username — a log shouldn't get
  rewritten after the fact. The renamed person's existing session becomes
  invalid (it's
  tied to the old username), so they'll need to log in again.
- Admin also has **self-service** username/password changes, in the
  topbar (Change username / Change password) — the same gap employees and
  TLs already had covered. `changeMyUsername` reuses the identical cascade
  logic as `changeUsername` (they share a `cascadeUsernameRename` helper),
  but differs in one deliberate way: since you're renaming *yourself*, it
  refreshes your session cookie to the new username immediately, so you
  stay logged in — no forced re-login like the admin-on-someone-else case.
  It's also not blocked for admin accounts the way `changeUsername` is;
  that restriction exists specifically to stop an admin renaming *another*
  admin account out from under them, which doesn't apply when you're doing
  it to your own account.

### Sending email

`backend/src/utils/email.js` sends real email once `SMTP_HOST` (and friends)
are set in `backend/.env` — any SMTP provider works (SendGrid, Mailgun,
Postmark, Amazon SES, your own mail server). **Leave `SMTP_HOST` empty for
local development**: invite emails are printed to the backend's console
instead of sent, and the `inviteUser`/`resendInvite` mutations also return
the onboarding link directly as `devPreviewUrl` (shown in the admin UI in an
amber box) — so you can test the whole flow without a mail provider. That
field is only ever populated when SMTP isn't configured, so it naturally
disappears once you set real credentials.

## Per-request caching (the N+1 fix)

`Task.assignedToName` and `Task.approvedByName` are GraphQL field
resolvers — they run once per task returned by a query. Before this fix,
each one called `store.getUsers()` directly, so a query like
`allTasks { name assignedToName }` returning 50 tasks meant **50 separate
reads of every user** for one request.

The fix lives in `backend/src/graphql/context.js`: `buildContext()` returns
a `getUsersCached()` function that memoizes the *promise* from
`store.getUsers()` for the lifetime of that one request. `nameFor()` in
`resolvers.js` calls `ctx.getUsersCached()` instead of `store.getUsers()`
directly, so the first call actually reads from the database and every
subsequent
call in the same request reuses that same in-flight/resolved promise — one
read no matter how many tasks are in the result. A fresh context (and so a
fresh cache) is created per request, so this never serves stale data across
requests.

This is deliberately *not* the `dataloader` package, even though the
problem is the classic one DataLoader solves. DataLoader's real value is
batching many different keys into one lookup — but this data layer doesn't
have a keyed lookup at all, `store.getUsers()` always returns the whole
file regardless of which user you're after. There's nothing to batch, only
something to cache once per request, so plain promise memoization is the
simpler tool that does the same job here.

## Concurrency safety

`backend/src/store.js` talks to MongoDB, and every mutation resolver goes
through `store.updateTasks(mutator)` / `updateUsers` / `updateInvites` /
`updateCompletions` / etc. — never a plain read followed later by a plain
write. That distinction matters: locking only the write step still lets
two concurrent requests both read the same stale snapshot before either
writes, so the second write silently erases the first request's change.
`update*()` wraps the read, the mutator's changes, and the write in one
MongoDB transaction (`session.withTransaction`, see `store.js`), so a
concurrent request always starts from the latest committed data — the
entire read-modify-write cycle is atomic, not just the write.

This is what actually stops, for example, two team leads approving the
same task at the same instant, or two rapid clicks on "Start task" both
succeeding: whichever request's transaction commits second sees the state
the first one just wrote, and its own validation (task not already
approved, no other active task, etc.) fails cleanly instead of silently
overwriting anything.

This matters specifically *because* of the serverless deployment target:
an earlier version of this store used an in-process JavaScript lock (a
promise chain) instead of a database transaction, which only guarantees
anything within a single long-lived process. On Vercel, concurrent
requests routinely land on entirely separate serverless instances with no
shared memory at all — an in-process lock provides zero protection there.
A transaction is enforced by the database itself, which every instance
talks to regardless of which one handles a given request, so it's the
correct tool once "the app" can mean more than one running process at a
time.

MongoDB transactions require a replica set — every Atlas cluster (even the
free M0 tier) already is one; local Docker use configures a single-node
replica set specifically so this works there too (see
`docker-compose.yml`).

The `mutate()` helper loads a whole "collection" (e.g. every task) into
memory, runs the mutator against it, and writes the whole thing back
inside the transaction — same tradeoff the JSON-file version had, just
now backed by a database instead of a file. Fine for the concurrency and
data volume a small team generates; if this ever needed to scale past
that, moving to per-document updates (one MongoDB document per task,
updated individually) would be the natural next step, and it's the kind
of change that stays contained to `store.js` — nothing in `resolvers.js`
would need to change, the same way it didn't when this moved from JSON
files to a database in the first place.

## Activity / audit log

Every sign-in (successful or not), sign-out, invite sent/resent/revoked/
accepted, password change, profile edit, task import, and task-state
transition is recorded via `backend/src/graphql/auditLog.js`, using the
same atomic `store.update*()` pattern as everything else. Each entry
captures the actor's username and role, their IP address, a
machine-readable action code (e.g. `task.approved`), a target type/id, and
a human-readable summary.

View it under Admin → **Activity log** — filterable by username, most
recent first, capped at 200 entries in the UI (the `auditLog` GraphQL query
accepts `limit` up to 500). The log itself keeps at most 5000 entries,
trimming the oldest first, so it won't grow unbounded on a long-running
server.

Team leads have the same tab (**Activity log** on their dashboard), but it's
a strict partition, not just a narrower view of the same list:

- **Team leads see only** employees starting, submitting, and completing
  tasks (`task.started` / `task.stage1_submitted` / `task.completed`) —
  nothing else. No logins, no profile/password changes, no admin or other-TL
  activity.
- **Admins see everything else instead** — employee logins/logouts/profile/
  password changes/invite-acceptance, plus every admin and team-lead action
  (including a TL's own approvals and admin's imports/reassigns) — but not
  employees' task actions, since those are TL-only now.

The two views never overlap. This is enforced in the resolver itself
(`backend/src/graphql/resolvers.js`, the `auditLog` query branches on
`current.role` and filters by an `EMPLOYEE_TASK_ACTIONS` allow-list), not
just hidden in the UI — calling the API directly gets the same partitioned
results for either role.

## Running locally (without Docker)

Needs a MongoDB connection either way — a free [Atlas](https://mongodb.com/cloud/atlas)
cluster (M0 tier) is the easiest option and works identically to what
Vercel uses in production; get its connection string from Atlas →
Database → Connect → Drivers.

```bash
# backend
cd backend
cp .env.example .env
# edit .env — set MONGODB_URI to your Atlas connection string
npm install
npm run dev          # http://localhost:4000/graphql

# frontend, in a second terminal
cd frontend
npm install
npm run dev           # http://localhost:5173, proxies /graphql to :4000
```

Open http://localhost:5173. Default admin login: **admin / admin123**. Set
`ADMIN_DEFAULT_PASSWORD` in `backend/.env` before the first run to seed a
different password instead (it's only read once, when the `users`
collection is empty) — or just log in and change it from the admin's
**Profile** page afterward.

## Running with Docker

No Atlas account needed here — `docker-compose.yml` runs its own MongoDB
container (configured as a single-node replica set, since `store.js`'s
transactions require one).

```bash
cp backend/.env.example backend/.env
# edit backend/.env — set a real JWT_SECRET and admin password
# (MONGODB_URI in this file is ignored under Docker — see below)

docker compose up --build
```

- Frontend: http://localhost:8080
- Backend GraphQL (direct): http://localhost:4000/graphql

The frontend's nginx container proxies `/graphql` to the backend container,
so the browser only ever talks to one origin — same pattern as the Vite dev
proxy locally, and the same same-origin approach Vercel's `vercel.json`
rewrite achieves in production. `docker-compose.yml` overrides `MONGODB_URI`
to point at its own `mongo` container regardless of what's in
`backend/.env`, so that file only needs the other settings (`JWT_SECRET`,
`PASSWORD_PEPPER`, etc.) for Docker use. Data persists in the `mongo_data`
Docker volume.

## Deploying to Vercel

One Vercel project covers both the frontend and the API — there's no
separate backend deployment or second project to set up.

1. **Get a MongoDB connection string.** [Atlas](https://mongodb.com/cloud/atlas),
   free M0 tier, is enough for this app (and, importantly, is a replica
   set — required for `store.js`'s transactions). Database → Connect →
   Drivers → copy the string, fill in your database user's password, add
   a database name before the `?` (e.g. `.../workflow?retryWrites=...`).
2. **Import the repo into Vercel** (New Project → import from GitHub).
   Leave the root directory as the repo root — `vercel.json` at the top
   level handles routing both the static frontend build and the
   `api/graphql.js` serverless function from there; there's nothing to
   change in Vercel's build settings.
3. **Set environment variables** (Project → Settings → Environment
   Variables) — same names as `backend/.env.example`, at minimum:
   `MONGODB_URI`, `JWT_SECRET`, `PASSWORD_PEPPER`, `COOKIE_SECURE=true`,
   `ADMIN_DEFAULT_PASSWORD`. `FRONTEND_URL` should be your Vercel
   deployment's own URL (e.g. `https://your-app.vercel.app`) — used both
   to build invite email links and as the CORS allowlist's base entry,
   though CORS barely matters here since the frontend and API share an
   origin by design. Everything else (`SMTP_*`, `GOOGLE_CLIENT_ID`,
   `IP_ALLOWLIST`, `ADDITIONAL_ALLOWED_ORIGINS`) is optional, same as
   local use.
4. **Deploy.** First request seeds the admin account the same way local/
   Docker use does (`app.js`'s `seedAdmin()`, called once per cold start,
   a no-op once the `users` collection is non-empty). Log in with
   `admin` / whatever you set `ADMIN_DEFAULT_PASSWORD` to, and change it
   from the Profile page.

A few things specific to running this way, worth knowing:

- **Cold starts.** The first request to a fresh serverless instance pays
  for `apollo.start()` plus the Mongo connection setup; `api/graphql.js`
  caches the built app (and `db.js` caches the Mongo connection) across
  that instance's later, warm invocations — so this cost is per cold
  start, not per request.
- **The general rate limiter is per-instance, not global.** `express-rate-limit`'s
  counters live in whichever serverless instance handled a given request,
  not in the database — under real traffic spread across multiple
  instances, the effective ceiling is softer than the configured
  300-per-5-minutes suggests. Login brute-force lockout doesn't have this
  gap, since it's specifically backed by the database
  (`utils/loginRateLimit.js`) rather than in-memory, because that
  particular protection actually needs to hold regardless of which
  instance picks up the next attempt.
- **No persistent local disk, by design.** This is *why* the database
  migration happened in the first place — don't add anything to this app
  that assumes writing to local disk will still be there on the next
  request; it won't be, on Vercel specifically.

## Security notes

- **Task spreadsheet uploads are capped at 5MB**, checked twice: the
  frontend (`UploadTasksTab.jsx`) rejects an oversized file before it's even
  read into the browser (so a huge file can't freeze the tab while parsing),
  and the backend (`backend/src/app.js`) independently caps the `/graphql`
  request body at 5MB and returns a clean `413` — this is the real
  enforcement, since the frontend check is trivially bypassed by anyone
  calling the API directly.
- **Password hashing: PBKDF2-HMAC-SHA256, salted and peppered, 210,000 iterations**
  (see `backend/src/utils/password.js`). Each password gets a random 16-byte
  salt (stored alongside the hash, in the self-describing format
  `pbkdf2_sha256$iterations$salt$hash`), and every hash also mixes in
  `PASSWORD_PEPPER` — a single secret shared by all passwords, kept only in
  `backend/.env` (or Vercel's env vars), never in the database. Comparison
  uses
  `crypto.timingSafeEqual` to avoid leaking timing information.
  **Set a real `PASSWORD_PEPPER` before any real use** — the server logs a
  warning on startup if it's left at the insecure dev default, and changing
  the pepper after real users exist invalidates every stored password (their
  hash was derived with the old one), so set it once and keep it backed up.
- Temporary passwords (from `resetPassword`) are generated with
  `crypto.randomInt`, not `Math.random()` — the latter is a fast, predictable
  PRNG that should never be used for anything security-sensitive.
- Invite tokens (`backend/src/utils/tokens.js`) are 256 bits from
  `crypto.randomBytes`, sent to the user once via email; only their plain
  SHA-256 hash is stored. Unlike passwords, no salt/pepper/slow-hashing is
  needed here — the token already has far more entropy than any brute-force
  attempt could cover, so a single fast hash is the correct, standard
  approach for "store a lookup-safe copy of a high-entropy secret."
- Sessions use a JWT in an **httpOnly** cookie — not readable by JS, not
  vulnerable to the usual localStorage-token XSS pattern. Verification pins
  `algorithms: ['HS256']` explicitly on both sign and verify
  (`backend/src/graphql/context.js` / `resolvers.js`) — leaving this
  unpinned is a real, well-known class of JWT bug (algorithm confusion),
  where `jsonwebtoken` would otherwise accept whatever algorithm a token
  claims to use rather than only the one this server actually signs with.
- Set `COOKIE_SECURE=true` in `backend/.env` once you're serving over HTTPS.
- Set a long, random `JWT_SECRET` before deploying anywhere real — the
  default in `.env.example` is a placeholder.
- The Apollo Sandbox at `/graphql` is open to anyone who can reach the
  backend. That's fine on a trusted network; disable introspection
  (`ApolloServer({ introspection: false })`) before exposing this publicly.

### Rate limiting

Two separate layers, deliberately not one shared limit — a single limit
across every operation would either be too loose to actually stop password
guessing or too strict for normal dashboard usage (tab switching, polling):

- **General abuse protection** (`backend/src/app.js`): `express-rate-limit`
  caps all `/graphql` traffic at 300 requests per 5 minutes per IP.
- **Login brute-force protection** (`backend/src/utils/loginRateLimit.js`):
  a separate, in-memory tracker keyed by IP + username specifically. 5
  failed attempts locks that combination out for 15 minutes — checked
  *before* the password comparison even runs, so it blocks further guessing
  even if attempt #6 happens to be the correct password. In-memory and
  reset on restart by design; this exists to slow down sustained automated
  guessing against one account, not to be a permanent database-backed
  blocklist.

### CORS policy

`backend/src/app.js` uses an explicit allowlist (`config.allowedOrigins`
— `FRONTEND_URL` plus anything in `ADDITIONAL_ALLOWED_ORIGINS`), not
"reflect whatever origin asked," which was the previous, looser behavior.
Requests with no `Origin` header at all (server-to-server calls, curl, the
health check) are let through regardless — CORS is a browser-enforced
mechanism, so there's nothing to check without a browser-supplied Origin,
and blocking those wouldn't add security, just break tooling. A rejected
origin gets a clean `403`, not Express's default opaque `500`.

### IP allowlisting

Off by default — `IP_ALLOWLIST` is empty unless you set it, and an empty
list is a true no-op (`backend/src/app.js`), so this can never lock you
out of your own app by accident. Set a comma-separated list of IPs to
restrict `/graphql` to just those (e.g. an office network or VPN range).
Double-check your own current IP before enabling this on a live
deployment — there's no separate admin override if you lock yourself out,
only editing the env var and restarting.

### Input sanitization

`backend/src/utils/sanitize.js` — applied to every free-text field a user
or an uploaded spreadsheet can set (full names, employee numbers, task
names, Procore numbers, usernames, API key labels). Strips control
characters, strips `<`/`>` (defense-in-depth against HTML/script injection
if a value is ever rendered somewhere that isn't auto-escaped — React
escapes by default, but the invite email body is raw HTML built with
string concatenation), trims, and caps length. Applied *after* the initial
non-empty check where relevant, with a re-check afterward — a spreadsheet
row whose name was only `<script>...</script>` needs to come out empty and
get filtered, not sneak through because the raw value looked non-empty.

### API keys — a separate, narrower access tier

`backend/src/utils/apiKeys.js`, `context.js`, `authHelpers.js`. Admin
creates a named key with specific scopes (Admin → API keys):
`read_tasks`, `read_completions`, `read_users`, `import_tasks`. A key is
presented as `Authorization: Bearer wf_...` and is checked via
`authorizeRoleOrApiKey(ctx, roles, scope)` — only on the handful of
operations that opt into accepting one (`allTasks`, `completions`,
`users`, `importTasks`). Everything else — approving tasks, changing
passwords, managing invites, all of it — still requires a real user
session; a key can never do more than what it's explicitly scoped for, and
never anything beyond what a real login could already do. Keys are hashed
like invite tokens (plain SHA-256 — same reasoning: high-entropy random
data, not a human password) and shown in full only once, at creation.
Revoking a key takes effect immediately.

### Google Sign-In (OAuth 2.0)

An addition alongside username/password, not a replacement —
`GOOGLE_CLIENT_ID` unset (the default) simply means the button never
renders and nothing else changes. When set:

1. `loginWithGoogle` (`resolvers.js`) verifies the ID token's signature
   server-side via `google-auth-library`, using Google's own public keys —
   the frontend never has to be trusted to have verified anything itself.
2. It matches the verified Google account's email against an *existing*
   user record and logs them in. **It does not create new accounts.** This
   app stays invite-only by design; Google sign-in is an alternate way to
   authenticate as someone an admin already invited, not a way around that
   invite requirement. No matching account → a clear "ask your admin to
   invite you" error, not a silently-created account.
3. The frontend fetches the client ID from a new public `publicConfig`
   query rather than needing its own separate env var — one source of
   truth in `backend/.env`, not two files that can drift out of sync.

To set this up: Google Cloud Console → APIs & Services → Credentials →
Create Credentials → OAuth client ID → Web application. Add your frontend
URL under "Authorized JavaScript origins." Put the client ID in
`backend/.env` as `GOOGLE_CLIENT_ID`.

### Deliberately not implemented: mTLS, request signing

Both assume a non-browser client (another server) authenticating to this
API with certificates or signed requests — neither applies to a browser
talking to its own backend over a normal login flow, and there's currently
no external system calling this API that either would actually protect.
Building them now would be complexity with nothing real behind it. If an
external integration shows up later, request signing (HMAC over the
request body + a shared secret, similar to how AWS SigV4 or webhook
signature verification works) is the more natural fit for this app's
architecture than mTLS, which would need a certificate-issuance story this
project has no other reason to have.

## Notes on dependency versions

`@apollo/server` is pinned to the latest **4.x** release. Apollo Server v5
dropped built-in Express 4 support and needs a separate
`@as-integrations/express5` package plus Express 5 — a bigger jump than this
migration needed. If you upgrade Express to v5 later, moving to Apollo
Server v5 at the same time is straightforward.
