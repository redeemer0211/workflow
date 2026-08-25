import React, { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { Card } from '../components/Card.jsx';
import { GhostBtn, PrimaryBtn } from '../components/Buttons.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { roleLabel } from '../utils/format.js';

export default function ProfileSettingsScreen({ onBack }) {
  const { user, refreshUser } = useAuth();
  const showToast = useToast();

  const [newUsername, setNewUsername] = useState('');
  const [usernameErr, setUsernameErr] = useState('');
  const [busyUsername, setBusyUsername] = useState(false);

  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [passErr, setPassErr] = useState({});
  const [busyPass, setBusyPass] = useState(false);

  const [busyStatus, setBusyStatus] = useState(false);

  async function saveUsername() {
    const trimmed = newUsername.trim();
    if (!trimmed) {
      setUsernameErr('Enter a new username');
      return;
    }
    setBusyUsername(true);
    try {
      const d = await api.changeMyUsername(trimmed);
      refreshUser(d.user);
      showToast('Username changed to ' + d.user.username);
      setNewUsername('');
      setUsernameErr('');
    } catch (e) {
      setUsernameErr(e.message);
    }
    setBusyUsername(false);
  }

  async function savePassword() {
    const okLen = p1.length >= 8;
    const okMatch = p1 === p2 && p2.length > 0;
    if (!okLen || !okMatch) {
      setPassErr({ p1: okLen ? '' : 'Use at least 8 characters', p2: okMatch ? '' : "Passwords don't match" });
      return;
    }
    setBusyPass(true);
    try {
      await api.changePassword(p1);
      showToast('Password updated');
      setP1('');
      setP2('');
      setPassErr({});
    } catch (e) {
      setPassErr({ p1: e.message });
    }
    setBusyPass(false);
  }

  async function toggleStatus() {
    setBusyStatus(true);
    try {
      const d = await api.setMyStatus(!user.onLeave);
      refreshUser(d.user);
      showToast(d.user.onLeave ? "You're now marked as on leave" : 'Welcome back — marked as available');
    } catch (e) {
      showToast(e.message);
    }
    setBusyStatus(false);
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Topbar
        badge={(user.fullName || user.username)[0].toUpperCase()}
        title="My profile"
        sub={roleLabel(user.role)}
        right={
          <GhostBtn onClick={onBack}>
            <ArrowLeft className="mr-1.5 inline h-4 w-4" />
            Back
          </GhostBtn>
        }
      />
      <div className="mx-auto max-w-xl px-8 py-10">
        <Card>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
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
          </div>
        </Card>

        <Card>
          <h3 className="mb-1 text-sm font-semibold text-gray-900">Availability</h3>
          <p className="mb-4 text-sm leading-relaxed text-gray-500">
            {user.role === 'tl'
              ? "While you're on leave, any task an employee sends for approval automatically pauses its timer until a team lead reviews it — theirs or another TL's."
              : user.role === 'admin'
              ? "Marking yourself on leave shows on your dashboard as a reminder — it doesn't restrict anything on its own."
              : "Marking yourself on leave keeps admins and team leads from assigning you new tasks while you're away."}
          </p>
          <div className="flex items-center justify-between rounded-lg bg-gray-50 p-4">
            <div>
              <div className="text-sm font-medium text-gray-900">{user.onLeave ? 'Currently on leave' : 'Currently available'}</div>
              <div className="text-xs text-gray-400">PTO / vacation status</div>
            </div>
            <button
              onClick={toggleStatus}
              disabled={busyStatus}
              className={
                'rounded-lg px-4 py-2 text-sm font-medium transition-colors disabled:opacity-50 ' +
                (user.onLeave ? 'bg-gray-900 text-white hover:bg-gray-700' : 'border border-gray-200 text-gray-700 hover:border-gray-400')
              }
            >
              {busyStatus ? 'Saving...' : user.onLeave ? 'Mark as available' : 'Mark as on leave'}
            </button>
          </div>
        </Card>

        <Card>
          <h3 className="mb-1 text-sm font-semibold text-gray-900">Change username</h3>
          <p className="mb-4 text-sm text-gray-500">
            Your assigned tasks and history move with the new username automatically. You'll stay signed in.
          </p>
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
        </Card>

        <Card>
          <h3 className="mb-1 text-sm font-semibold text-gray-900">Change password</h3>
          <p className="mb-4 text-sm text-gray-500">Use at least 8 characters.</p>
          <Field label="New password" error={passErr.p1}>
            <input
              type="password"
              className={passErr.p1 ? inputErrClass : inputClass}
              value={p1}
              onChange={(e) => setP1(e.target.value)}
            />
          </Field>
          <Field label="Confirm new password" error={passErr.p2}>
            <input
              type="password"
              className={passErr.p2 ? inputErrClass : inputClass}
              value={p2}
              onChange={(e) => setP2(e.target.value)}
            />
          </Field>
          <PrimaryBtn onClick={savePassword} disabled={busyPass}>
            {busyPass ? 'Saving...' : 'Save password'}
          </PrimaryBtn>
        </Card>
      </div>
    </div>
  );
}
