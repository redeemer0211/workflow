import crypto from 'crypto';

// Same reasoning as invite tokens (utils/tokens.js): an API key is
// high-entropy random data, not a human-chosen password, so a single
// fast SHA-256 hash is the right tool for "store a lookup-safe copy"
// — no salt/pepper/slow-hashing needed. The "wf_" prefix makes a leaked
// key recognizable at a glance (e.g. in a secret-scanning tool) without
// needing to know it came from this app specifically.
export function generateApiKey() {
  return 'wf_' + crypto.randomBytes(24).toString('hex');
}

export function hashApiKey(rawKey) {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}
