import React, { useEffect, useState } from 'react';
import { Mail } from 'lucide-react';
import { api } from '../api/client.js';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';

const roleLabel = (r) => (r === 'tl' ? 'Team Lead' : 'Employee');

export default function OnboardScreen({ token, onComplete }) {
  const [loading, setLoading] = useState(true);
  const [inviteError, setInviteError] = useState('');
  const [invite, setInvite] = useState(null);

  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setInviteError('This link is missing an invite token.');
      setLoading(false);
      return;
    }
    api
      .inviteInfo(token)
      .then((info) => setInvite(info))
      .catch((e) => setInviteError(e.message))
      .finally(() => setLoading(false));
  }, [token]);

  async function submit() {
    const okUsername = username.trim().length > 0;
    const okPassword = password.length >= 8;
    const okConfirm = password === confirmPassword && confirmPassword.length > 0;
    const okName = fullName.trim().length > 0;
    const okEmp = employeeNumber.trim().length > 0;

    if (!okUsername || !okPassword || !okConfirm || !okName || !okEmp) {
      setErrors({
        username: okUsername ? '' : 'Choose a username',
        password: okPassword ? '' : 'Use at least 8 characters',
        confirmPassword: okConfirm ? '' : "Passwords don't match",
        fullName: okName ? '' : 'Enter your full name',
        employeeNumber: okEmp ? '' : 'Enter your employee number',
      });
      return;
    }

    setBusy(true);
    try {
      const d = await api.acceptInvite({
        token,
        username: username.trim(),
        password,
        fullName: fullName.trim(),
        employeeNumber: employeeNumber.trim(),
      });
      onComplete(d.user);
    } catch (e) {
      setErrors({ username: e.message });
    }
    setBusy(false);
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-white text-gray-400">Loading…</div>;
  }

  if (inviteError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-white p-5">
        <div className="w-full max-w-sm text-center">
          <div className="mx-auto mb-6 flex h-10 w-10 items-center justify-center rounded-full bg-red-50">
            <Mail className="h-4 w-4 text-red-500" />
          </div>
          <h1 className="mb-2 text-xl font-semibold text-gray-900">This link isn't valid</h1>
          <p className="text-sm text-gray-500">{inviteError}</p>
          <p className="mt-4 text-sm text-gray-400">Ask your admin to send you a new invite.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-5">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-full bg-gray-900">
          <Mail className="h-4 w-4 text-white" />
        </div>
        <h1 className="mb-1.5 text-xl font-semibold text-gray-900">Set up your account</h1>
        <p className="mb-8 text-sm text-gray-500">
          Invited as <strong className="text-gray-700">{roleLabel(invite.role)}</strong> to{' '}
          <strong className="text-gray-700">{invite.email}</strong>
        </p>

        <Field label="Username" error={errors.username}>
          <input
            className={errors.username ? inputErrClass : inputClass}
            value={username}
            onChange={(e) => {
              setUsername(e.target.value);
              setErrors((er) => ({ ...er, username: '' }));
            }}
            placeholder="jdelacruz"
          />
        </Field>
        <Field label="Password" error={errors.password}>
          <input
            type="password"
            className={errors.password ? inputErrClass : inputClass}
            value={password}
            onChange={(e) => {
              setPassword(e.target.value);
              setErrors((er) => ({ ...er, password: '' }));
            }}
          />
        </Field>
        <Field label="Confirm password" error={errors.confirmPassword}>
          <input
            type="password"
            className={errors.confirmPassword ? inputErrClass : inputClass}
            value={confirmPassword}
            onChange={(e) => {
              setConfirmPassword(e.target.value);
              setErrors((er) => ({ ...er, confirmPassword: '' }));
            }}
          />
        </Field>
        <Field label="Full name" error={errors.fullName}>
          <input
            className={errors.fullName ? inputErrClass : inputClass}
            value={fullName}
            onChange={(e) => {
              setFullName(e.target.value);
              setErrors((er) => ({ ...er, fullName: '' }));
            }}
            placeholder="Juan Dela Cruz"
          />
        </Field>
        <Field label="Employee number" error={errors.employeeNumber}>
          <input
            className={errors.employeeNumber ? inputErrClass : inputClass}
            value={employeeNumber}
            onChange={(e) => {
              setEmployeeNumber(e.target.value);
              setErrors((er) => ({ ...er, employeeNumber: '' }));
            }}
            placeholder="e.g. EMP-0042"
          />
        </Field>

        <PrimaryBtn onClick={submit} disabled={busy} className="w-full">
          {busy ? 'Creating account...' : 'Create account'}
        </PrimaryBtn>
      </div>
    </div>
  );
}
