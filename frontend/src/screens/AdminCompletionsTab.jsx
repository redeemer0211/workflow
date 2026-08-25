import React, { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { formatMoney, formatDuration } from '../utils/format.js';

export default function AdminCompletionsTab() {
  const showToast = useToast();
  const [completions, setCompletions] = useState([]);
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([api.completions(), api.listUsers()])
      .then(([c, u]) => {
        setCompletions(c.completions);
        setUsers(u.users);
      })
      .catch((e) => showToast(e.message))
      .finally(() => setLoading(false));
  }, []);

  function nameFor(username) {
    const u = users.find((x) => x.username === username);
    return u && u.fullName ? u.fullName : username;
  }

  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-gray-900">Completion log</h3>
      <p className="mb-5 text-sm text-gray-500">Every finished task, what was recorded, and how long it took.</p>
      {loading ? (
        <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
      ) : !completions.length ? (
        <EmptyState>No completed tasks yet.</EmptyState>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
                <th className="py-2.5">Name</th>
                <th>Procore #</th>
                <th>Employee</th>
                <th>Amount</th>
                <th>Conversion</th>
                <th>GCPay</th>
                <th>Lien</th>
                <th>CC</th>
                <th>Check</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              {completions
                .slice()
                .reverse()
                .map((c, i) => (
                  <tr key={i} className="border-b border-gray-50 text-gray-700">
                    <td className="py-3">{c.taskName}</td>
                    <td className="font-mono text-xs">{c.procoreNumber || '—'}</td>
                    <td>{nameFor(c.username)}</td>
                    <td className="font-mono text-xs">{formatMoney(c.amount)}</td>
                    <td>
                      <Chip status={c.successfulConversion ? 'yes' : 'no'}>{c.successfulConversion ? 'Yes' : 'No'}</Chip>
                    </td>
                    <td className="text-gray-400">{c.addedToGCPay ? '✓' : '—'}</td>
                    <td className="text-gray-400">{c.lienReleaseSigned ? '✓' : '—'}</td>
                    <td className="text-gray-400">{c.paidByCreditCard ? '✓' : '—'}</td>
                    <td className="text-gray-400">{c.paidByCheck ? '✓' : '—'}</td>
                    <td className="font-mono text-xs text-emerald-600">{formatDuration(c.durationMs)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
