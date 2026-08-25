import React, { useEffect, useState } from 'react';
import { Copy, Mail } from 'lucide-react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn, SmallBtn } from '../components/Buttons.jsx';
import { formatDate, roleLabel } from '../utils/format.js';
import AdminUserProfileModal from './AdminUserProfileModal.jsx';

export default function AdminTeamTab() {
  const showToast = useToast();
  const [users, setUsers] = useState([]);
  const [invites, setInvites] = useState([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('user');
  const [inviteErr, setInviteErr] = useState('');
  const [sentInfo, setSentInfo] = useState(null);
  const [busy, setBusy] = useState(false);
  const [profileUser, setProfileUser] = useState(null);

  async function load() {
    setLoading(true);
    try {
      const [u, i] = await Promise.all([api.listUsers(), api.pendingInvites()]);
      setUsers(u.users);
      setInvites(i.invites);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function submitInvite() {
    const email = inviteEmail.trim();
    if (!email) {
      setInviteErr('Enter an email address');
      return;
    }
    setBusy(true);
    try {
      const d = await api.invite(email, inviteRole);
      setSentInfo(d);
      setInviteEmail('');
      setInviteErr('');
      load();
    } catch (e) {
      setInviteErr(e.message);
    }
    setBusy(false);
  }

  async function resend(id) {
    try {
      const d = await api.resendInvite(id);
      setSentInfo(d);
      showToast('Invite resent to ' + d.email);
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  async function revoke(id) {
    if (!confirm('Revoke this invite? The link in their email will stop working.')) return;
    try {
      await api.revokeInvite(id);
      showToast('Invite revoked');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  async function resetPassword(username) {
    try {
      const d = await api.resetPassword(username);
      showToast('Password reset for ' + d.username);
      setSentInfo({ resetPassword: d });
    } catch (e) {
      showToast(e.message);
    }
  }

  async function removeUser(username) {
    if (!confirm('Remove ' + username + '? Their assigned tasks will stay but become unassigned.')) return;
    try {
      await api.removeUser(username);
      showToast('User removed');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <>
      <Card>
        <h3 className="mb-1 text-sm font-semibold text-gray-900">Invite a user</h3>
        <p className="mb-5 text-sm text-gray-500">
          Sends an email with an onboarding link. They pick their own username and password, and fill in their profile —
          nothing to share yourself.
        </p>
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-[220px] flex-1">
            <Field label="Email address" error={inviteErr}>
              <input
                type="email"
                className={inviteErr ? inputErrClass : inputClass}
                value={inviteEmail}
                onChange={(e) => {
                  setInviteEmail(e.target.value);
                  setInviteErr('');
                }}
                placeholder="jdelacruz@company.com"
              />
            </Field>
          </div>
          <div className="min-w-[160px] flex-1">
            <Field label="Role">
              <select className={inputClass} value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                <option value="user">Employee</option>
                <option value="tl">Team lead</option>
              </select>
            </Field>
          </div>
          {/* Mirrors Field's label-height and error-height spacers exactly,
              so the button lines up with the inputs above regardless of
              whether an error is showing — a plain margin here would only
              match one of the two states. */}
          <div>
            <div className="mb-1.5 h-4 text-xs" aria-hidden="true">
              &nbsp;
            </div>
            <PrimaryBtn onClick={submitInvite} disabled={busy}>
              Send invite
            </PrimaryBtn>
            <div className="mt-1.5 min-h-[16px]" aria-hidden="true" />
          </div>
        </div>

        {sentInfo && sentInfo.resetPassword && (
          <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm">
            <div className="text-gray-600">
              Share this new password with <strong className="text-gray-900">{sentInfo.resetPassword.username}</strong>:
            </div>
            <div className="my-2 font-mono text-base text-gray-900">{sentInfo.resetPassword.password}</div>
            <button
              onClick={() =>
                navigator.clipboard.writeText(sentInfo.resetPassword.password).catch(() => {})
              }
              className="inline-flex items-center gap-1.5 text-xs font-medium text-gray-500 hover:text-gray-900"
            >
              <Copy className="h-3.5 w-3.5" />
              Copy password
            </button>
          </div>
        )}

        {sentInfo && !sentInfo.resetPassword && (
          <div className="mt-2 rounded-xl border border-gray-100 bg-gray-50 p-4 text-sm">
            <div className="flex items-center gap-2 text-gray-700">
              <Mail className="h-4 w-4 text-gray-400" />
              Invite sent to <strong className="text-gray-900">{sentInfo.email}</strong>
            </div>
            {sentInfo.devPreviewUrl && (
              <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
                <div className="mb-1 text-xs font-medium text-amber-800">
                  No SMTP configured on the backend — here's the link so you can test locally:
                </div>
                <div className="break-all font-mono text-xs text-amber-900">{sentInfo.devPreviewUrl}</div>
                <button
                  onClick={() => navigator.clipboard.writeText(sentInfo.devPreviewUrl).catch(() => {})}
                  className="mt-2 inline-flex items-center gap-1.5 text-xs font-medium text-amber-800 hover:text-amber-950"
                >
                  <Copy className="h-3.5 w-3.5" />
                  Copy link
                </button>
              </div>
            )}
          </div>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 text-sm font-semibold text-gray-900">Pending invitations</h3>
        <p className="mb-5 text-sm text-gray-500">Sent but not yet accepted. Links expire after 7 days.</p>
        {loading ? (
          <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
        ) : !invites.length ? (
          <EmptyState>No pending invitations.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">Email</th>
                <th>Role</th>
                <th>Sent</th>
                <th>Expires</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {invites.map((inv) => {
                const expired = new Date(inv.expiresAt).getTime() < Date.now();
                return (
                  <tr key={inv.id} className="border-b border-gray-50 text-gray-700">
                    <td className="py-3">{inv.email}</td>
                    <td>{roleLabel(inv.role)}</td>
                    <td className="text-xs text-gray-400">{formatDate(inv.createdAt)}</td>
                    <td className={'text-xs ' + (expired ? 'text-red-500' : 'text-gray-400')}>
                      {expired ? 'Expired' : formatDate(inv.expiresAt)}
                    </td>
                    <td className="text-right">
                      <SmallBtn onClick={() => resend(inv.id)}>Resend</SmallBtn>
                      <SmallBtn danger onClick={() => revoke(inv.id)}>
                        Revoke
                      </SmallBtn>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Card>
        <h3 className="mb-1 text-sm font-semibold text-gray-900">Team members</h3>
        <p className="mb-5 text-sm text-gray-500">Everyone who's completed onboarding.</p>
        {loading ? (
          <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
        ) : !users.length ? (
          <EmptyState>No team members yet.</EmptyState>
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">Username</th>
                <th>Name</th>
                <th>Employee #</th>
                <th>Email</th>
                <th>Role</th>
                <th>Joined</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.username} className="border-b border-gray-50 text-gray-700">
                  <td className="py-3">
                    <button
                      onClick={() => setProfileUser(u)}
                      className="font-mono text-xs text-gray-900 underline decoration-gray-300 underline-offset-2 hover:decoration-gray-900"
                    >
                      {u.username}
                    </button>
                  </td>
                  <td>{u.fullName || <span className="text-gray-300">—</span>}</td>
                  <td className="font-mono text-xs">{u.employeeNumber || '—'}</td>
                  <td className="text-xs">{u.email || '—'}</td>
                  <td>{roleLabel(u.role)}</td>
                  <td className="text-xs text-gray-400">{formatDate(u.createdAt)}</td>
                  <td className="text-right">
                    {u.role !== 'admin' && (
                      <>
                        <SmallBtn onClick={() => setProfileUser(u)}>Profile</SmallBtn>
                        <SmallBtn onClick={() => resetPassword(u.username)}>Reset password</SmallBtn>
                        <SmallBtn danger onClick={() => removeUser(u.username)}>
                          Remove
                        </SmallBtn>
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <AdminUserProfileModal
        user={profileUser}
        onClose={() => setProfileUser(null)}
        onUpdated={(updatedUser) => {
          setProfileUser(updatedUser);
          load();
        }}
      />
    </>
  );
}
