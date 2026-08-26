import { MongoClient } from 'mongodb';

// The most common Node.js/MongoDB convention (matches MongoDB's own
// official Next.js/Vercel starter templates); MONGO_URL is checked too
// since a few hosting integrations use that name instead.
const uri = process.env.MONGODB_URI || process.env.MONGO_URL || '';

if (!uri) {
  console.warn(
    'WARNING: No MongoDB connection string found (MONGODB_URI). The app will fail on ' +
      'first database access. Set one in Vercel\'s environment variables (e.g. from a free ' +
      'MongoDB Atlas cluster — see README) or in backend/.env for local use.'
  );
}

// Cached at module scope, not created fresh per call — Node's module
// cache means this file only actually runs once per warm serverless
// instance, so a plain module-level promise here is naturally reused
// across that instance's later invocations instead of opening a brand
// new connection on every single request. Without this, any real
// traffic would exhaust Atlas's connection limit fast: each concurrent
// serverless instance would keep spawning its own new connection instead
// of sharing the one it already has.
let clientPromise = null;
export function getClient() {
  if (!uri) throw new Error('No database configured — set MONGODB_URI.');
  if (!clientPromise) {
    const client = new MongoClient(uri);
    clientPromise = client.connect();
  }
  return clientPromise;
}
