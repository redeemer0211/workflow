import { getClient } from './db.js';

// Same public shape as every version of this file before it (JSON files,
// then Postgres) — every resolver calls store.getUsers() /
// store.updateUsers(mutator) / etc. exactly as it always has, unaware of
// what's actually persisting the data. Here: one document per
// "collection" (users, tasks, completions, ...) in a single MongoDB
// collection called kv_store, `_id` set to the collection name itself —
// the same {key, data} shape the Postgres version used, translated to
// MongoDB's document model instead of a SQL table.
const COLLECTION = 'kv_store';

async function getKvCollection() {
  const client = await getClient();
  return client.db().collection(COLLECTION);
}

async function readJSON(key, defaultValue) {
  const col = await getKvCollection();
  const doc = await col.findOne({ _id: key });
  return doc ? doc.data : defaultValue;
}

// The important one — same role as every earlier version: the read, the
// mutator's changes, and the write all happen as one atomic unit, so two
// concurrent requests (however many separate serverless instances they
// land on) can't both read a stale copy and have the second write
// silently clobber the first's change.
//
// The JSON-file version got this from an in-process lock (a JS Promise
// chain) — which only works within a single long-lived Node process. On
// Vercel, concurrent requests can land on entirely separate serverless
// instances with no shared memory at all, so that approach provides no
// guarantee there. A MongoDB transaction replaces it: `withTransaction`
// runs the read + mutate + write as one all-or-nothing unit at the
// database itself — which every instance talks to, not application
// memory only one instance has — and the driver automatically retries
// the whole callback if it hits a transient write conflict from another
// concurrent transaction touching the same document. Requires a replica
// set, which every MongoDB Atlas cluster is, including the free M0 tier;
// a bare single-node `mongod` with no replica set configured does not
// support transactions, so local development needs at least Atlas (or a
// locally-configured single-node replica set) rather than a totally
// default local install.
async function mutate(key, defaultValue, mutator) {
  const client = await getClient();
  const col = client.db().collection(COLLECTION);
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      const doc = await col.findOne({ _id: key }, { session });
      const data = doc ? doc.data : defaultValue;
      result = await mutator(data);
      await col.updateOne({ _id: key }, { $set: { data } }, { session, upsert: true });
    });
    return result;
  } finally {
    await session.endSession();
  }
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

  // Login brute-force tracking (utils/loginRateLimit.js) — database-backed
  // rather than an in-memory Map for the same reason everything else here
  // is: a Map only protects whichever single serverless instance handled
  // a given request, not the lockout as a whole.
  getLoginAttempts: () => readJSON('login_attempts', {}),
  updateLoginAttempts: (mutator) => mutate('login_attempts', {}, mutator),
};
