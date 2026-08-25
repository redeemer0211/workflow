import React, { useEffect, useRef, useState } from 'react';
import { Lock } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';

const GSI_SCRIPT_SRC = 'https://accounts.google.com/gsi/client';

// Loads the Google Identity Services script once and caches the promise —
// several LoginScreen mounts (e.g. after a logout) shouldn't each inject
// their own copy of the script tag.
let gsiPromise = null;
function loadGoogleScript() {
  if (window.google && window.google.accounts && window.google.accounts.id) return Promise.resolve();
  if (!gsiPromise) {
    gsiPromise = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = GSI_SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = resolve;
      script.onerror = () => reject(new Error('Could not load Google Sign-In'));
      document.head.appendChild(script);
    });
  }
  return gsiPromise;
}

export default function LoginScreen() {
  const { login, refreshUser } = useAuth();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [errU, setErrU] = useState(false);
  const [errP, setErrP] = useState(false);
  const [fail, setFail] = useState('');
  const [busy, setBusy] = useState(false);
  const [googleFail, setGoogleFail] = useState('');

  const googleButtonRef = useRef(null);
  const [googleReady, setGoogleReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function handleGoogleCredential(response) {
      setGoogleFail('');
      try {
        const d = await api.loginWithGoogle(response.credential);
        refreshUser(d.user);
      } catch (e) {
        setGoogleFail(e.message || 'Google sign-in failed.');
      }
    }

    api
      .publicConfig()
      .then(async (cfg) => {
        if (cancelled || !cfg.googleSignInEnabled || !cfg.googleClientId) return;
        await loadGoogleScript();
        if (cancelled) return;
        window.google.accounts.id.initialize({
          client_id: cfg.googleClientId,
          callback: handleGoogleCredential,
        });
        if (googleButtonRef.current) {
          window.google.accounts.id.renderButton(googleButtonRef.current, {
            type: 'standard',
            theme: 'outline',
            size: 'large',
            width: 328,
          });
        }
        setGoogleReady(true);
      })
      // publicConfig() failing (e.g. backend briefly unreachable) should
      // never break the normal username/password form — it just means no
      // Google button shows up this time.
      .catch(() => {});

    return () => {
      cancelled = true;
    };
  }, [refreshUser]);

  async function submit() {
    const okU = username.trim().length > 0;
    const okP = password.length > 0;
    setErrU(!okU);
    setErrP(!okP);
    setFail('');
    if (!okU || !okP) return;
    setBusy(true);
    try {
      await login(username.trim(), password);
    } catch (e) {
      setFail(e.message || 'Incorrect username or password.');
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-5">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-full bg-gray-900">
          <Lock className="h-4 w-4 text-white" />
        </div>
        <h1 className="mb-1.5 text-xl font-semibold text-gray-900">Workflow</h1>
        <p className="mb-8 text-sm text-gray-500">Sign in with the credentials your admin gave you.</p>

        <Field label="Username" error={errU ? 'Enter your username' : ''}>
          <input
            className={errU ? inputErrClass : inputClass}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErrU(false);
              setFail('');
            }}
          />
        </Field>
        <Field label="Password" error={errP ? 'Enter your password' : ''}>
          <input
            type="password"
            className={errP ? inputErrClass : inputClass}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrP(false);
              setFail('');
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') submit();
            }}
          />
        </Field>
        {fail && <div className="mb-4 text-xs text-red-500">{fail}</div>}
        <PrimaryBtn onClick={submit} disabled={busy} className="w-full">
          {busy ? 'Signing in...' : 'Sign in'}
        </PrimaryBtn>

        {/* Always rendered so the ref exists before publicConfig() resolves
            — hidden via display:none rather than conditionally mounted, so
            Google's renderButton() has a real DOM node to attach to. */}
        <div className={googleReady ? 'mt-5' : 'hidden'}>
          <div className="mb-4 flex items-center gap-3 text-xs text-gray-400">
            <div className="h-px flex-1 bg-gray-100" />
            or
            <div className="h-px flex-1 bg-gray-100" />
          </div>
          <div ref={googleButtonRef} className="flex justify-center" />
          {googleFail && <div className="mt-3 text-xs text-red-500">{googleFail}</div>}
        </div>

        <div className="mt-8 border-t border-gray-100 pt-5 text-xs leading-relaxed text-gray-400">
          Accounts are invite-only and created by your admin.
        </div>
      </div>
    </div>
  );
}
