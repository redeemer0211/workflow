import React, { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { SmallBtn } from '../components/Buttons.jsx';
import { formatMoney } from '../utils/format.js';

export default function AdminAllTasksTab() {
  const showToast = useToast();
  const [tasks, setTasks] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const [t, u] = await Promise.all([api.allTasks(), api.listUsers()]);
      setTasks(t.tasks);
      setUsers(u.users);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function reassign(id, username) {
    try {
      await api.reassignTask(id, username);
      showToast('Reassigned');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }
  async function remove(id) {
    if (!confirm('Delete this task?')) return;
    try {
      await api.deleteTask(id);
      showToast('Task deleted');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  const usernames = users.filter((u) => u.role === 'user').map((u) => u.username);

  return (
    <Card>
      <h3 className="mb-5 text-sm font-semibold text-gray-900">All tasks</h3>
      {loading ? (
        <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
      ) : !tasks.length ? (
        <EmptyState>No tasks uploaded yet.</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
              <th className="py-2.5">Name</th>
              <th>Procore #</th>
              <th>Assigned to</th>
              <th>Status</th>
              <th>Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {tasks
              .slice()
              .reverse()
              .map((t) => {
                const locked = ['in_progress', 'pending_approval', 'approved'].includes(t.status);
                return (
                  <tr key={t.id} className="border-b border-gray-50 text-gray-700">
                    <td className="py-3">{t.name}</td>
                    <td className="font-mono text-xs">{t.procoreNumber || '—'}</td>
                    <td>
                      {!locked && usernames.length ? (
                        <select
                          value={t.assignedTo || ''}
                          onChange={(e) => reassign(t.id, e.target.value)}
                          className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700"
                        >
                          <option value="">Unassigned</option>
                          {usernames.map((u) => {
                            const rec = users.find((x) => x.username === u);
                            const onLeave = rec && rec.onLeave;
                            return (
                              <option key={u} value={u} disabled={onLeave} className={onLeave ? 'text-gray-300' : ''}>
                                {(rec && rec.fullName) || u}
                                {onLeave ? ' (On leave)' : ''}
                              </option>
                            );
                          })}
                        </select>
                      ) : (
                        <span>{t.assignedToName || '—'}</span>
                      )}
                    </td>
                    <td>
                      <Chip status={t.assignedTo ? t.status : 'invalid'}>
                        {t.assignedTo ? t.status.replace('_', ' ') : 'unassigned'}
                      </Chip>
                    </td>
                    <td className="font-mono text-xs">{t.amount != null ? formatMoney(t.amount) : '—'}</td>
                    <td className="text-right">
                      {!locked ? (
                        <SmallBtn danger onClick={() => remove(t.id)}>
                          Delete
                        </SmallBtn>
                      ) : (
                        <span className="text-xs text-gray-300">locked</span>
                      )}
                    </td>
                  </tr>
                );
              })}
          </tbody>
        </table>
      )}
    </Card>
  );
}
