import React, { useState } from 'react';
import { api } from '../api/client.js';
import { useToast } from '../context/ToastContext.jsx';
import { Chip } from '../components/Chip.jsx';
import { Modal } from '../components/Modal.jsx';
import { Field, inputClass, inputErrClass } from '../components/Field.jsx';
import { PrimaryBtn } from '../components/Buttons.jsx';
import { formatMoney, formatTimer } from '../utils/format.js';
import { useInterval } from '../hooks/useInterval.js';
import { usePersistentState, clearPersistentState } from '../hooks/usePersistentState.js';

// Employee-selectable break types — what shows in the "Take a break" picker.
const BREAK_TYPES = [
  { value: 'lunch', label: 'Lunch' },
  { value: 'break', label: 'Break' },
  { value: 'bathroom', label: 'Bathroom break' },
];
// Display labels for every possible currentBreakType, including the
// system-only 'tl_leave' value an employee can never pick themselves.
const BREAK_LABELS = {
  ...Object.fromEntries(BREAK_TYPES.map((b) => [b.value, b.label])),
  tl_leave: 'Team lead on leave',
};

function draftKeysFor(taskId) {
  return {
    amount: 'draft_stage1_amount_' + taskId,
    conv: 'draft_stage1_conv_' + taskId,
    gcpay: 'draft_stage2_gcpay_' + taskId,
    lien: 'draft_stage2_lien_' + taskId,
    cc: 'draft_stage2_cc_' + taskId,
    chk: 'draft_stage2_chk_' + taskId,
  };
}

export default function ActivePanel({ task, onChanged }) {
  const showToast = useToast();
  const [now, setNow] = useState(Date.now());
  useInterval(() => setNow(Date.now()), 1000);

  const isPaused = !!task.pausedAt;
  // tl_leave is system-driven (no TL available to review) — distinct from
  // an employee-taken break in that there's no "Resume" button for it; only
  // an actual TL approving the task can clear it (see resolvers.js).
  const isTLLeavePause = isPaused && task.currentBreakType === 'tl_leave';
  const isEmployeeBreak = isPaused && !isTLLeavePause;

  const startedMs = new Date(task.startedAt).getTime();
  const totalPausedMs = task.totalPausedMs || 0;
  // While paused (either kind), freeze at the moment it was paused rather
  // than letting "now" keep advancing — that's what stops the timer.
  const elapsed = isPaused
    ? new Date(task.pausedAt).getTime() - startedMs - totalPausedMs
    : now - startedMs - totalPausedMs;

  const [breakModalOpen, setBreakModalOpen] = useState(false);
  const [busyBreak, setBusyBreak] = useState(false);

  // Persisted to localStorage, keyed per task, so opening the new Profile
  // page (which unmounts this panel) — or anything else that causes a
  // remount — doesn't wipe out whatever the employee has half-filled-in.
  const keys = draftKeysFor(task.id);
  const [amount, setAmount] = usePersistentState(keys.amount, '');
  const [conv, setConv] = usePersistentState(keys.conv, null);
  const [errAmount, setErrAmount] = useState(false);
  const [errConv, setErrConv] = useState(false);
  const [busy1, setBusy1] = useState(false);

  const [gcpay, setGcpay] = usePersistentState(keys.gcpay, false);
  const [lien, setLien] = usePersistentState(keys.lien, false);
  const [cc, setCc] = usePersistentState(keys.cc, false);
  const [chk, setChk] = usePersistentState(keys.chk, false);
  const [err2, setErr2] = useState(false);
  const [busy2, setBusy2] = useState(false);

  async function startBreak(breakType) {
    setBusyBreak(true);
    try {
      await api.pauseTask(task.id, breakType);
      showToast("You're on " + BREAK_LABELS[breakType].toLowerCase());
      setBreakModalOpen(false);
      onChanged();
    } catch (e) {
      showToast(e.message);
    }
    setBusyBreak(false);
  }

  async function resumeWork() {
    setBusyBreak(true);
    try {
      await api.resumeTask(task.id);
      showToast('Welcome back — timer resumed');
      onChanged();
    } catch (e) {
      showToast(e.message);
    }
    setBusyBreak(false);
  }

  async function submit1() {
    const okAmount = amount !== '' && Number(amount) >= 0;
    const okConv = conv !== null;
    setErrAmount(!okAmount);
    setErrConv(!okConv);
    if (!okAmount || !okConv) return;
    setBusy1(true);
    try {
      await api.submitStage1(task.id, Number(amount), conv === 'yes');
      showToast('Sent for TL approval');
      clearPersistentState(keys.amount);
      clearPersistentState(keys.conv);
      onChanged();
    } catch (e) {
      showToast(e.message);
    }
    setBusy1(false);
  }

  async function submit2() {
    const valid = gcpay && lien && (cc || chk);
    setErr2(!valid);
    if (!valid) return;
    setBusy2(true);
    try {
      await api.submitStage2(task.id, { addedToGCPay: gcpay, lienReleaseSigned: lien, paidByCreditCard: cc, paidByCheck: chk });
      showToast('Task marked done');
      Object.values(keys).forEach(clearPersistentState);
      onChanged();
    } catch (e) {
      showToast(e.message);
    }
    setBusy2(false);
  }

  const canPause = !isPaused && ['in_progress', 'approved'].includes(task.status);
  const statusLabel = isTLLeavePause
    ? 'Waiting — team lead on leave'
    : isEmployeeBreak
    ? 'On ' + BREAK_LABELS[task.currentBreakType]
    : task.status === 'pending_approval'
    ? 'Waiting for approval'
    : task.status === 'approved'
    ? 'Final steps'
    : 'In progress';
  const dotColor = isTLLeavePause
    ? 'bg-violet-500'
    : isEmployeeBreak
    ? 'bg-amber-500'
    : task.status === 'pending_approval'
    ? 'bg-violet-500'
    : 'bg-gray-900';

  return (
    <div className="mb-10 rounded-2xl border border-gray-100 bg-white p-8">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={'h-1.5 w-1.5 rounded-full ' + dotColor} />
          <span className="text-xs font-medium text-gray-400">{statusLabel} — locked</span>
        </div>
        {canPause && (
          <button
            onClick={() => setBreakModalOpen(true)}
            className="text-xs font-medium text-gray-500 underline decoration-gray-300 underline-offset-2 hover:text-gray-900 hover:decoration-gray-900"
          >
            Take a break
          </button>
        )}
      </div>
      <h2 className="mb-1 text-xl font-semibold text-gray-900">{task.name}</h2>
      <div className="mb-6 font-mono text-xs text-gray-400">Procore # {task.procoreNumber}</div>
      <div className="mb-1 font-mono text-xs text-gray-400">Procore # {task.procoreNumber}</div>
      <div className="mb-6 text-xs text-gray-400">
          {task.startedAt
          ? 'Started at ' + new Date(task.startedAt).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
          : 'Loading...'}
      </div>

      {isEmployeeBreak ? (
        <div className="rounded-lg bg-amber-50 p-6 text-center">
          <div className="mb-1 text-sm font-semibold text-amber-800">
            You're on {BREAK_LABELS[task.currentBreakType].toLowerCase()}
          </div>
          <p className="mb-4 text-xs leading-relaxed text-amber-700">
            The timer is paused and won't count this time against you. Resume when you're back to continue.
          </p>
          <PrimaryBtn onClick={resumeWork} disabled={busyBreak}>
            {busyBreak ? 'Resuming...' : 'Resume task'}
          </PrimaryBtn>
        </div>
      ) : (
        <>
          {task.status === 'in_progress' && (
            <div>
              <Field label="Amount" error={errAmount ? 'Enter a valid amount' : ''}>
                <input
                  type="number"
                  step="0.01"
                  placeholder="0.00"
                  className={errAmount ? inputErrClass : inputClass}
                  value={amount}
                  onChange={(e) => {
                    setAmount(e.target.value);
                    setErrAmount(false);
                  }}
                />
              </Field>
              <div className="mb-5">
                <label className="mb-1.5 block text-xs font-medium text-gray-500">Successful conversion</label>
                <div className="flex gap-2.5">
                  {['yes', 'no'].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => {
                        setConv(v);
                        setErrConv(false);
                      }}
                      className={
                        'flex-1 rounded-lg border px-4 py-2.5 text-sm font-medium transition-colors ' +
                        (conv === v ? 'border-gray-900 bg-gray-900 text-white' : 'border-gray-200 text-gray-600 hover:border-gray-300')
                      }
                    >
                      {v === 'yes' ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
                {errConv && <div className="mt-1.5 text-xs text-red-500">Select yes or no</div>}
              </div>
              <PrimaryBtn onClick={submit1} disabled={busy1}>
                {busy1 ? 'Submitting...' : 'Submit for TL approval'}
              </PrimaryBtn>
            </div>
          )}

          {task.status === 'pending_approval' && (
            <div>
              <div className="mb-5 flex flex-wrap gap-8 rounded-lg bg-gray-50 p-4">
                <div>
                  <div className="text-xs text-gray-400">Amount</div>
                  <div className="font-mono text-sm text-gray-900">{formatMoney(task.amount)}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Successful conversion</div>
                  <Chip status={task.successfulConversion ? 'yes' : 'no'}>{task.successfulConversion ? 'Yes' : 'No'}</Chip>
                </div>
              </div>
              {isTLLeavePause ? (
                <div className="rounded-lg bg-violet-50 p-5 text-center text-sm leading-relaxed text-violet-800">
                  <div className="mb-1 font-semibold">Team lead(s) currently on leave</div>
                  Review is paused until one is available — this wait won't count against your tracked time.
                </div>
              ) : (
                <div className="rounded-lg bg-gray-50 p-5 text-center text-sm leading-relaxed text-gray-500">
                  Submitted for team lead review. This task stays locked until it's approved — you'll see the next steps
                  here once that happens.
                </div>
              )}
            </div>
          )}

          {task.status === 'approved' && (
            <div>
              <div className="mb-5 flex flex-wrap gap-8 rounded-lg bg-gray-50 p-4">
                <div>
                  <div className="text-xs text-gray-400">Amount</div>
                  <div className="font-mono text-sm text-gray-900">{formatMoney(task.amount)}</div>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Successful conversion</div>
                  <Chip status="yes">Yes</Chip>
                </div>
                <div>
                  <div className="text-xs text-gray-400">Approved by</div>
                  <div className="text-sm text-gray-700">{task.approvedByName}</div>
                </div>
              </div>
              {[
                { label: 'Added to GCPay', req: true, val: gcpay, set: setGcpay },
                { label: 'Lien release signed', req: true, val: lien, set: setLien },
                { label: 'Paid by credit card', req: false, val: cc, set: setCc },
                { label: 'Paid by check', req: false, val: chk, set: setChk },
              ].map((row) => (
                <div key={row.label} className="flex items-center gap-3 border-b border-gray-50 py-3 last:border-b-0">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-gray-900"
                    checked={row.val}
                    onChange={(e) => row.set(e.target.checked)}
                  />
                  <label className="text-sm text-gray-700">
                    {row.label}{' '}
                    {row.req ? <span className="text-red-500">*</span> : <span className="ml-1 text-xs text-gray-400">optional</span>}
                  </label>
                </div>
              ))}
              {err2 && (
                <div className="mb-2 mt-3 text-xs text-red-500">
                  Check GCPay and lien release, and at least one payment method.
                </div>
              )}
              <PrimaryBtn onClick={submit2} disabled={busy2} className="mt-4">
                {busy2 ? 'Saving...' : 'Mark as done'}
              </PrimaryBtn>
            </div>
          )}
        </>
      )}

      <Modal open={breakModalOpen} title="Take a break" onClose={() => setBreakModalOpen(false)}>
        <p className="mb-4 text-sm leading-relaxed text-gray-500">
          Pick what kind of break this is. The timer pauses until you resume — that time won't count toward this task's
          tracked duration.
        </p>
        <div className="space-y-2">
          {BREAK_TYPES.map((bt) => (
            <button
              key={bt.value}
              onClick={() => startBreak(bt.value)}
              disabled={busyBreak}
              className="w-full rounded-lg border border-gray-200 px-4 py-3 text-left text-sm font-medium text-gray-700 transition-colors hover:border-gray-400 hover:bg-gray-50 disabled:opacity-50"
            >
              {bt.label}
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
