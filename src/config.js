import dotenv from 'dotenv';
dotenv.config();

function parseList(raw) {
  return (raw || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  port: process.env.PORT || 4000,
  jwtSecret: process.env.JWT_SECRET || 'dev-secret-change-me',
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  adminDefaultPassword: process.env.ADMIN_DEFAULT_PASSWORD || 'admin123',
  passwordPepper: process.env.PASSWORD_PEPPER || 'dev-pepper-change-me',
  // Used to build the onboarding link sent in invite emails, e.g.
  // https://your-app.com/onboard?token=...
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT) || 587,
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Workflow <no-reply@workflow.local>',
  },
  // CORS: always includes frontendUrl itself; ADDITIONAL_ALLOWED_ORIGINS
  // covers e.g. a staging URL. Deliberately NOT "allow everything" — see
  // index.js for how this is enforced.
  allowedOrigins: [process.env.FRONTEND_URL || 'http://localhost:5173', ...parseList(process.env.ADDITIONAL_ALLOWED_ORIGINS)],
  // Off by default (empty = no restriction) so this can never lock you out
  // of your own app by accident. Only restricts anything once you
  // deliberately set it.
  ipAllowlist: parseList(process.env.IP_ALLOWLIST),
  // Verifies "Sign in with Google" ID tokens server-side. Get this from
  // Google Cloud Console → APIs & Services → Credentials → OAuth client ID
  // (type: Web application). Leave unset to disable Google sign-in — the
  // frontend button simply won't render.
  googleClientId: process.env.GOOGLE_CLIENT_ID || '',
};

if (config.passwordPepper === 'dev-pepper-change-me') {
  console.warn(
    'WARNING: PASSWORD_PEPPER is unset — using the insecure development default. ' +
      'Set a long random value in backend/.env before deploying anywhere real.'
  );
}

if (!config.smtp.host) {
  console.warn(
    'WARNING: SMTP_HOST is unset — invite emails will be printed to this console instead of sent. ' +
      'Set SMTP_HOST/SMTP_PORT/SMTP_USER/SMTP_PASS in backend/.env to send real emails.'
  );
}

if (config.ipAllowlist.length) {
  console.warn('IP allowlisting is ON — only these IPs can reach the API: ' + config.ipAllowlist.join(', '));
}

if (!config.googleClientId) {
  console.log('GOOGLE_CLIENT_ID is unset — Google sign-in is disabled; username/password login still works normally.');
}

