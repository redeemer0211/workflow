import { createApp } from '../backend/src/app.js';

// Cached across warm invocations of the same underlying instance — a cold
// start pays for Apollo's startup + the admin-seed check once; a warm
// instance reuses the same built app. Caching the *promise* (not just the
// eventual app) means several requests that all land on a freshly-cold
// instance at nearly the same moment share one initialization instead of
// each kicking off their own.
let appPromise = null;
function getApp() {
  if (!appPromise) appPromise = createApp();
  return appPromise;
}

export default async function handler(req, res) {
  const app = await getApp();
  return app(req, res);
}
