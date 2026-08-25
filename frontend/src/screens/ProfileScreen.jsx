import React, { useState } from 'react';
import { UserCircle2 } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';

export default function ProfileScreen() {
  const { refreshUser } = useAuth();
  const [fullName, setFullName] = useState('');
  const [employeeNumber, setEmployeeNumber] = useState('');
  const [email, setEmail] = useState('');
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  async function submit() {
    const okName = fullName.trim().length > 0;
    const okEmp = employeeNumber.trim().length > 0;
    const okEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
    if (!okName || !okEmp || !okEmail) {
      setErrors({
        fullName: okName ? '' : 'Enter your full name',
        employeeNumber: okEmp ? '' : 'Enter your employee number',
        email: okEmail ? '' : 'Enter a valid email',
      });
      return;
    }
    setBusy(true);
    try {
      const d = await api.saveProfile({ fullName: fullName.trim(), employeeNumber: employeeNumber.trim(), email: email.trim() });
      refreshUser(d.user);
    } catch (e) {
      setErrors({ employeeNumber: e.message });
    }
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-white p-5">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex h-10 w-10 items-center justify-center rounded-full bg-gray-900">
          <UserCircle2 className="h-4 w-4 text-white" />
        </div>
        <h1 className="mb-1.5 text-xl font-semibold text-gray-900">Complete your profile</h1>
        <p className="mb-8 text-sm text-gray-500">
          Your admin will use your employee number to link uploaded tasks to your account.
        </p>

        <Field label="Full name" error={errors.fullName}>
          <input
            className={errors.fullName ? inputErrClass : inputClass}
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            placeholder="Juan Dela Cruz"
          />
        </Field>
        <Field label="Employee number" error={errors.employeeNumber}>
          <input
            className={errors.employeeNumber ? inputErrClass : inputClass}
            value={employeeNumber}
            onChange={(e) => setEmployeeNumber(e.target.value)}
            placeholder="e.g. EMP-0042"
          />
        </Field>
        <Field label="Email" error={errors.email}>
          <input
            type="email"
            className={errors.email ? inputErrClass : inputClass}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="you@company.com"
          />
        </Field>
        <PrimaryBtn onClick={submit} disabled={busy} className="w-full">
          {busy ? 'Saving...' : 'Continue'}
        </PrimaryBtn>
      </div>
    </div>
  );
}
