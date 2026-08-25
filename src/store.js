import fs from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, '..', 'data');

// Per-key queue: every operation (read-for-mutation, or plain write) against
// a given file waits for the previous one to finish before it starts. This
// is what actually prevents concurrent requests from colliding — see the
// long comment on `mutate()` below for why a lock on the write step alone
// isn't enough.
const locks = {};
function withLock(key, fn) {
  const prev = locks[key] || Promise.resolve();
  const next = prev.then(fn, fn);
  locks[key] = next.catch(() => {});
  return next;
}

function fileFor(name) {
  return path.join(DATA_DIR, name + '.json');
}

async function readJSONRaw(name, defaultValue) {
  const file = fileFor(name);
  try {
    const raw = await fs.readFile(file, 'utf8');
    return JSON.parse(raw);
  } catch (e) {
    await fs.mkdir(DATA_DIR, { recursive: true });
    await fs.writeFile(file, JSON.stringify(defaultValue, null, 2));
    return defaultValue;
  }
}

async function writeJSONRaw(name, value) {
  await fs.mkdir(DATA_DIR, { recursive: true });
  await fs.writeFile(fileFor(name), JSON.stringify(value, null, 2));
}

// Plain read — safe any time you're not about to write back a modified
// version of the same data (e.g. a GraphQL query that just returns a list).
function readJSON(name, defaultValue) {
  return readJSONRaw(name, defaultValue);
}

// Plain write — only safe when you're unconditionally replacing the whole
// file with a value you didn't derive from reading it moments earlier
// (rare; prefer mutate() below for anything read-then-modify).
function writeJSON(name, value) {
  return withLock(name, () => writeJSONRaw(name, value));
}

// The important one. Reads, lets the mutator function modify the data
// in place (or return a fresh value), writes the result back — all inside
// a single held lock, so no other mutate()/writeJSON() call on the same
// key can run in between.
//
// Why this matters: `getTasks()` then `saveTasks()` as two separate calls
// has a gap between the read and the write. If two requests both read
// before either writes — e.g. an employee starting a task at the same
// moment a team lead approves a different one — the second write silently
// overwrites the first request's change, because it was built from a
// now-stale in-memory copy. Locking only the write step (the old
// `writeJSON`-only design) does not fix this: both requests can still
// finish their reads before either starts writing. `mutate()` closes that
// window by holding the lock across the read too, so a second concurrent
// call simply waits its turn and always starts from the *latest* data.
function mutate(name, defaultValue, mutator) {
  return withLock(name, async () => {
    const data = await readJSONRaw(name, defaultValue);
    const result = await mutator(data);
    await writeJSONRaw(name, data);
    return result;
  });
}

export const store = {
  getUsers: () => readJSON('users', []),
  updateUsers: (mutator) => mutate('users', [], mutator),

  getTasks: () => readJSON('tasks', []),
  updateTasks: (mutator) => mutate('tasks', [], mutator),

  getCompletions: () => readJSON('completions', []),
  updateCompletions: (mutator) => mutate('completions', [], mutator),

  getInvites: () => readJSON('invites', []),
  updateInvites: (mutator) => mutate('invites', [], mutator),

  getAuditLog: () => readJSON('audit_log', []),
  updateAuditLog: (mutator) => mutate('audit_log', [], mutator),

  getApiKeys: () => readJSON('api_keys', []),
  updateApiKeys: (mutator) => mutate('api_keys', [], mutator),

  // Only used for the one-time startup seed in index.js, which runs before
  // the server accepts any requests — no concurrent access is possible yet,
  // so the plain unlocked write is fine there specifically.
  saveUsers: (u) => writeJSON('users', u),
};
