import React, { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { formatDate } from '../utils/format.js';

export default function TLHistoryTab() {
  const showToast = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .approvedByMe()
      .then((d) => setTasks(d.tasks))
      .catch((e) => showToast(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Card>
      <h3 className="mb-5 text-sm font-semibold text-gray-900">Tasks you've approved</h3>
      {loading ? (
        <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
      ) : !tasks.length ? (
        <EmptyState>You haven't approved any tasks yet.</EmptyState>
      ) : (
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 text-left text-xs font-medium text-gray-400">
              <th className="py-2.5">Name</th>
              <th>Procore #</th>
              <th>Employee</th>
              <th>Status</th>
              <th>Approved</th>
            </tr>
          </thead>
          <tbody>
            {tasks
              .slice()
              .reverse()
              .map((t) => (
                <tr key={t.id} className="border-b border-gray-50 text-gray-700">
                  <td className="py-3">{t.name}</td>
                  <td className="font-mono text-xs">{t.procoreNumber}</td>
                  <td>{t.assignedToName}</td>
                  <td>
                    <Chip status={t.status}>{t.status.replace('_', ' ')}</Chip>
                  </td>
                  <td className="text-xs text-gray-400">{formatDate(t.approvedAt)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </Card>
  );
}
