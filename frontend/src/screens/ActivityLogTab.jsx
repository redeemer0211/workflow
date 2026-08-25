import React, { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Field, inputClass } from '../components/Field.jsx';
import { formatDate, roleLabel } from '../utils/format.js';

const ACTION_LABELS = {
  'auth.login': 'Signed in',
  'auth.login_failed': 'Failed sign-in',
  'auth.logout': 'Signed out',
  'invite.sent': 'Invite sent',
  'invite.resent': 'Invite resent',
  'invite.revoked': 'Invite revoked',
  'invite.accepted': 'Onboarded',
  'user.profile_saved': 'Profile updated',
  'user.password_changed': 'Password changed',
  'user.password_reset': 'Password reset',
  'user.password_set': 'Password set by admin',
  'user.removed': 'User removed',
  'task.imported': 'Tasks imported',
  'task.reassigned': 'Task reassigned',
  'task.deleted': 'Task deleted',
  'task.started': 'Task started',
  'task.paused': 'Break started',
  'task.resumed': 'Break ended',
  'task.stage1_submitted': 'Sent for approval',
  'task.approved': 'Task approved',
  'task.completed': 'Task completed',
};

export default function ActivityLogTab() {
  const { user } = useAuth();
  const isTL = user.role === 'tl';
  const showToast = useToast();
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterUsername, setFilterUsername] = useState('');

  async function load(username) {
    setLoading(true);
    try {
      const d = await api.auditLog(200, username || undefined);
      setEntries(d.entries);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  function applyFilter() {
    load(filterUsername.trim());
  }

  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-gray-900">Activity log</h3>
      <p className="mb-5 text-sm text-gray-500">
        {isTL
          ? 'Employees starting, submitting, and completing tasks — most recent first. Showing up to 200 entries.'
          : "Sign-ins, account changes, and admin/team-lead actions. Employees' task activity is on the team lead dashboard instead. Most recent first, showing up to 200 entries."}
      </p>
      <div className="mb-5 flex flex-wrap items-end gap-3">
        <div className="min-w-[200px] flex-1">
          <Field label="Filter by username">
            <input
              className={inputClass}
              value={filterUsername}
              onChange={(e) => setFilterUsername(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') applyFilter();
              }}
              placeholder="e.g. jdelacruz (leave blank for everyone)"
            />
          </Field>
        </div>
      </div>

      {loading ? (
        <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
      ) : !entries.length ? (
        <EmptyState>No activity recorded yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">When</th>
                <th>Who</th>
                <th>Role</th>
                <th>Action</th>
                <th>Details</th>
                <th>IP</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => (
                <tr key={e.id} className="border-b border-gray-50 text-gray-700">
                  <td className="py-3 text-xs text-gray-400">{formatDate(e.timestamp)}</td>
                  <td className="font-mono text-xs">{e.actorUsername || <span className="text-gray-300">—</span>}</td>
                  <td className="text-xs">{e.actorRole ? roleLabel(e.actorRole) : <span className="text-gray-300">—</span>}</td>
                  <td className="text-xs">{ACTION_LABELS[e.action] || e.action}</td>
                  <td className="text-xs text-gray-600">{e.summary}</td>
                  <td className="font-mono text-xs text-gray-400">{e.ip || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
