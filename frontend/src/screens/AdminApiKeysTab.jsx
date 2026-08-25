import React, { useEffect, useState } from 'react';
import { Copy, KeyRound } from 'lucide-react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn, SmallBtn } from '../components/Buttons.jsx';
import { formatDate } from '../utils/format.js';

const SCOPE_OPTIONS = [
  { value: 'read_tasks', label: 'Read tasks' },
  { value: 'read_completions', label: 'Read completions' },
  { value: 'read_users', label: 'Read team list' },
  { value: 'import_tasks', label: 'Import tasks' },
];

export default function AdminApiKeysTab() {
  const showToast = useToast();
  const [keys, setKeys] = useState([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState('');
  const [scopes, setScopes] = useState([]);
  const [nameErr, setNameErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const d = await api.apiKeys();
      setKeys(d.keys);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  function toggleScope(value) {
    setScopes((prev) => (prev.includes(value) ? prev.filter((s) => s !== value) : [...prev, value]));
  }

  async function create() {
    const trimmed = name.trim();
    if (!trimmed) {
      setNameErr('Give this key a name');
      return;
    }
    if (!scopes.length) {
      setNameErr('Select at least one permission');
      return;
    }
    setBusy(true);
    try {
      const result = await api.createApiKey(trimmed, scopes);
      setRevealed(result);
      setName('');
      setScopes([]);
      setNameErr('');
      load();
    } catch (e) {
      setNameErr(e.message);
    }
    setBusy(false);
  }

  async function revoke(id, keyName) {
    if (!confirm('Revoke "' + keyName + '"? Anything using it will stop working immediately.')) return;
    try {
      await api.revokeApiKey(id);
      showToast('Key revoked');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <>
      <Card>
        <h3 className="mb-1 text-sm font-semibold text-gray-900">Create an API key</h3>
        <p className="mb-5 text-sm leading-relaxed text-gray-500">
          A separate, machine-only access tier — for scripts and external tools, not for people. A key can never do more
          than the permissions you grant it here, and never anything a normal login can't already do (no approving
          tasks, no changing passwords, etc. — just the operations listed below).
        </p>
        <div className="mb-4 max-w-sm">
          <Field label="Name" error={nameErr}>
            <input
              className={nameErr ? inputErrClass : inputClass}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setNameErr('');
              }}
              placeholder="e.g. Reporting script"
            />
          </Field>
        </div>
        <div className="mb-5">
          <div className="mb-2 text-xs font-medium text-gray-500">Permissions</div>
          <div className="flex flex-wrap gap-2">
            {SCOPE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                onClick={() => toggleScope(opt.value)}
                className={
                  'rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ' +
                  (scopes.includes(opt.value)
                    ? 'border-gray-900 bg-gray-900 text-white'
                    : 'border-gray-200 text-gray-600 hover:border-gray-300')
                }
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
        <PrimaryBtn onClick={create} disabled={busy}>
          {busy ? 'Creating...' : 'Create key'}
        </PrimaryBtn>

        {revealed && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm">
            <div className="mb-1 flex items-center gap-2 text-amber-800">
              <KeyRound className="h-4 w-4" />
              This is the only time this key is shown — copy it now.
            </div>
            <div className="my-2 break-all font-mono text-xs text-amber-900">{revealed.key}</div>
            <button
              onClick={() => navigator.clipboard.writeText(revealed.key).catch(() => {})}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 hover:text-amber-950"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy key
            </button>
          </div>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 text-sm font-semibold text-gray-900">Existing keys</h3>
        <p className="mb-5 text-sm text-gray-500">Pass a key as an HTTP header: Authorization: Bearer &lt;key&gt;</p>
        {loading ? (
          <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
        ) : !keys.length ? (
          <EmptyState>No API keys yet.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">Name</th>
                <th>Permissions</th>
                <th>Created</th>
                <th>Last used</th>
                <th>Status</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id} className="border-b border-gray-50 text-gray-700">
                  <td className="py-3">{k.name}</td>
                  <td className="text-xs text-gray-500">{k.scopes.join(', ')}</td>
                  <td className="text-xs text-gray-400">{formatDate(k.createdAt)}</td>
                  <td className="text-xs text-gray-400">{k.lastUsedAt ? formatDate(k.lastUsedAt) : 'Never'}</td>
                  <td className="text-xs">
                    {k.revoked ? <span className="text-red-500">Revoked</span> : <span className="text-emerald-600">Active</span>}
                  </td>
                  <td className="text-right">
                    {!k.revoked && (
                      <SmallBtn danger onClick={() => revoke(k.id, k.name)}>
                        Revoke
                      </SmallBtn>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </>
  );
}
