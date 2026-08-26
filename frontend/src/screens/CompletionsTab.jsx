import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Card } from '../components/Card.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { GhostBtn } from '../components/Buttons.jsx';
import { formatMoney, formatDuration, formatDate } from '../utils/format.js';

const CSV_HEADERS = [
  'Task name',
  'Procore #',
  'Employee',
  'Amount',
  'Successful conversion',
  'Approved by',
  'Added to GCPay',
  'Lien release signed',
  'Paid by credit card',
  'Paid by check',
  'Started at',
  'Completed at',
  'Duration',
];

// Wraps a value in quotes (doubling any internal quotes) only when it
// actually needs it — a comma, quote, or newline inside a task name would
// otherwise silently break the column alignment when opened in a
// spreadsheet.
function csvCell(value) {
  const str = value === null || value === undefined ? '' : String(value);
  return /[",\n]/.test(str) ? '"' + str.replace(/"/g, '""') + '"' : str;
}

export default function CompletionsTab() {
  const { user } = useAuth();
  const isTL = user.role === 'tl';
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

  function downloadCsv() {
    // Same most-recent-first order as the table below, so the export
    // matches what's on screen rather than surprising anyone comparing them.
    const rows = completions
      .slice()
      .reverse()
      .map((c) => [
        c.taskName,
        c.procoreNumber || '',
        nameFor(c.username),
        // Amount as a plain number, not the "$1,234.56" display string —
        // that way it's directly summable in Excel/Sheets, not text.
        c.amount ?? '',
        c.successfulConversion ? 'Yes' : 'No',
        c.approvedByTL ? nameFor(c.approvedByTL) : '',
        c.addedToGCPay ? 'Yes' : 'No',
        c.lienReleaseSigned ? 'Yes' : 'No',
        c.paidByCreditCard ? 'Yes' : 'No',
        c.paidByCheck ? 'Yes' : 'No',
        c.startedAt ? formatDate(c.startedAt) : '',
        c.completedAt ? formatDate(c.completedAt) : '',
        formatDuration(c.durationMs),
      ]);

    const csv = [CSV_HEADERS, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n');
    // Leading BOM so Excel (which otherwise guesses the wrong encoding)
    // reads names with accented/non-ASCII characters correctly.
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'completions-' + new Date().toISOString().slice(0, 10) + '.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  return (
    <Card>
      <div className="mb-5">
        <div className="flex items-center justify-between gap-4">
          <h3 className="text-sm font-semibold text-gray-900">Completion log</h3>
          <GhostBtn
            onClick={downloadCsv}
            disabled={loading || !completions.length}
            className="shrink-0 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
          >
            <Download className="mr-1.5 inline h-4 w-4" />
            Download CSV
          </GhostBtn>
        </div>
        <p className="mt-1 text-sm text-gray-500">
          {isTL
            ? 'Tasks you approved that have since been completed, with what was recorded and how long they took.'
            : 'Every finished task, what was recorded, and how long it took.'}
        </p>
      </div>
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