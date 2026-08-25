import React, { useEffect, useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';
import { formatMoney, formatDate } from '../utils/format.js';

export default function TLPendingTab() {
  const showToast = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);

  async function load() {
    setLoading(true);
    try {
      const d = await api.pendingApproval();
      setTasks(d.tasks);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  async function approve(id) {
    try {
      await api.approveTask(id);
      showToast('Approved');
      load();
    } catch (e) {
      showToast(e.message);
    }
  }

  return (
    <Card>
      <h3 className="mb-1 text-sm font-semibold text-gray-900">Waiting on your review</h3>
      <p className="mb-5 text-sm text-gray-500">
        Check the amount and conversion result the employee submitted, then approve to let them continue.
      </p>
      {loading ? (
        <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
      ) : !tasks.length ? (
        <EmptyState>Nothing waiting on review right now.</EmptyState>
      ) : (
        <div className="space-y-3">
          {tasks.map((t) => (
            <div key={t.id} className="rounded-xl border border-gray-100 p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-semibold text-gray-900">{t.name}</h4>
                  <div className="mt-0.5 text-xs text-gray-400">
                    Procore #{t.procoreNumber} · submitted by {t.assignedToName}
                  </div>
                </div>
                <PrimaryBtn onClick={() => approve(t.id)}>Approve</PrimaryBtn>
              </div>
              <div className="mt-4 flex flex-wrap gap-8 rounded-lg bg-gray-50 p-4">
                <div>
                  <div className="text-xs text-gray-400">Amount</div>
                  <div className="font-mono text-sm text-gray-900">{formatMoney(t.amount)}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Successful conversion</div>
                  <Chip status={t.successfulConversion ? 'yes' : 'no'}>{t.successfulConversion ? 'Yes' : 'No'}</Chip>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Submitted</div>
                  <div className="text-sm text-gray-700">{formatDate(t.submittedAt)}</div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
