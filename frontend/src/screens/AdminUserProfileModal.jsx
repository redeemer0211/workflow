import React, { useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Modal } from '../components/Modal.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';
import { formatDate, roleLabel } from '../utils/format.js';

export default function AdminUserProfileModal({ user, onClose, onUpdated }) {
  const showToast = useToast();

  const [newUsername, setNewUsername] = useState('');
  const [usernameErr, setUsernameErr] = useState('');
  const [busyUsername, setBusyUsername] = useState(false);

  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  async function saveUsername() {
    const trimmed = newUsername.trim();
    if (!trimmed) {
      setUsernameErr('Enter a new username');
      return;
    }
    setBusyUsername(true);
    try {
      const d = await api.changeUsername(user.username, trimmed);
      showToast('Username changed to ' + d.user.username);
      setNewUsername('');
      setUsernameErr('');
      // The rest of this modal (and the password form below, if used next)
      // needs to keep referring to the *new* username from here on — this
      // swaps the prop the parent is holding rather than leaving it stale.
      if (onUpdated) onUpdated(d.user);
    } catch (e) {
      setUsernameErr(e.message);
    }
    setBusyUsername(false);
  }

  async function savePassword() {
    const okLen = p1.length >= 8;
    const okMatch = p1 === p2 && p2.length > 0;
    if (!okLen || !okMatch) {
      setErrors({ p1: okLen ? '' : 'Use at least 8 characters', p2: okMatch ? '' : "Passwords don't match" });
      return;
    }
    setBusy(true);
    try {
      await api.setUserPassword(user.username, p1);
      showToast('Password updated for ' + user.username);
      setP1('');
      setP2('');
      setErrors({});
    } catch (e) {
      setErrors({ p1: e.message });
    }
    setBusy(false);
  }

  return (
    <Modal open={!!user} title="User profile" onClose={onClose}>
      <div className="mb-5 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-gray-50 p-4 text-sm">
        <div>
          <div className="text-xs text-gray-400">Username</div>
          <div className="font-mono text-gray-900">{user.username}</div>
        </div>
        <div>
          <div className="text-xs text-gray-400">Role</div>
          <div className="text-gray-900">{roleLabel(user.role)}</div>
        </div>
        <div>
          <div className="text-xs text-gray-400">Full name</div>
          <div className="text-gray-900">{user.fullName || '—'}</div>
        </div>
        <div>
          <div className="text-xs text-gray-400">Employee #</div>
          <div className="font-mono text-gray-900">{user.employeeNumber || '—'}</div>
        </div>
        <div className="col-span-2">
          <div className="text-xs text-gray-400">Email</div>
          <div className="text-gray-900">{user.email || '—'}</div>
        </div>
        <div className="col-span-2">
          <div className="text-xs text-gray-400">Joined</div>
          <div className="text-gray-900">{formatDate(user.createdAt)}</div>
        </div>
      </div>

      {user.role === 'admin' ? (
        <p className="text-xs text-gray-400">Admin accounts aren't managed here.</p>
      ) : (
        <>
          <div className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">Change username</div>
          <Field label="New username" error={usernameErr}>
            <input
              className={usernameErr ? inputErrClass : inputClass}
              value={newUsername}
              onChange={(e) => {
                setNewUsername(e.target.value);
                setUsernameErr('');
              }}
              placeholder={user.username}
            />
          </Field>
          <PrimaryBtn onClick={saveUsername} disabled={busyUsername}>
            {busyUsername ? 'Saving...' : 'Save username'}
          </PrimaryBtn>
          <p className="mt-2.5 text-xs leading-relaxed text-gray-400">
            Their assigned tasks and approval history move with the new username automatically. They'll need to log in
            again afterward — their current session is tied to the old one.
          </p>

          <div className="my-6 border-t border-gray-100" />

          <div className="mb-3 text-xs font-medium uppercase tracking-wide text-gray-400">Set a new password</div>
          <Field label="New password" error={errors.p1}>
            <input
              type="password"
              className={errors.p1 ? inputErrClass : inputClass}
              value={p1}
              onChange={(e) => setP1(e.target.value)}
            />
          </Field>
          <Field label="Confirm new password" error={errors.p2}>
            <input
              type="password"
              className={errors.p2 ? inputErrClass : inputClass}
              value={p2}
              onChange={(e) => setP2(e.target.value)}
            />
          </Field>
          <PrimaryBtn onClick={savePassword} disabled={busy}>
            {busy ? 'Saving...' : 'Save password'}
          </PrimaryBtn>
        </>
      )}
    </Modal>
  );
}
