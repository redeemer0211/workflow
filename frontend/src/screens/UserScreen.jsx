import React, { useEffect, useState } from 'react';
import { LogOut, UserCircle2 } from 'lucide-react';
import { api } from '../api/client.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useToast } from '../context/ToastContext.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { GhostBtn, PrimaryBtn } from '../components/Buttons.jsx';
import { Modal } from '../components/Modal.jsx';
import { EmptyState } from '../components/EmptyState.jsx';
import { Chip } from '../components/Chip.jsx';
import { formatDuration } from '../utils/format.js';
import ProfileSettingsScreen from './ProfileSettingsScreen.jsx';
import ActivePanel from './ActivePanel.jsx';
import TaskCard from './TaskCard.jsx';

export default function UserScreen() {
  const { user, logout } = useAuth();
  const showToast = useToast();
  const [tasks, setTasks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [startId, setStartId] = useState(null);
  const [showProfile, setShowProfile] = useState(false);

  async function load() {
    setLoading(true);
    try {
      const d = await api.myTasks();
      setTasks(d.tasks);
    } catch (e) {
      showToast(e.message);
    }
    setLoading(false);
  }
  useEffect(() => {
    load();
  }, []);

  if (showProfile) {
    return <ProfileSettingsScreen onBack={() => setShowProfile(false)} />;
  }

  const active = tasks.find((t) => ['in_progress', 'pending_approval', 'approved'].includes(t.status));
  const pending = tasks.filter((t) => t.status === 'assigned');
  const done = tasks.filter((t) => t.status === 'completed');
  const displayed = user.fullName || user.username;
  const startTask = tasks.find((t) => t.id === startId);

  async function confirmStart() {
    try {
      await api.startTask(startId);
      setStartId(null);
      load();
    } catch (e) {
      showToast(e.message);
      setStartId(null);
    }
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Topbar
        badge={displayed[0].toUpperCase()}
        title={displayed}
        sub="My tasks"
        right={
          <>
            <GhostBtn onClick={() => setShowProfile(true)}>
              <UserCircle2 className="mr-1.5 inline h-4 w-4" />
              Profile
            </GhostBtn>
            <GhostBtn onClick={logout}>
              <LogOut className="mr-1.5 inline h-4 w-4" />
              Log out
            </GhostBtn>
          </>
        }
      />
      <div className="mx-auto max-w-6xl px-8 py-10">
        {user.onLeave && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            You're currently marked as <strong>on leave</strong>. Admins and team leads won't assign you new tasks while
            this is on. Update it from your{' '}
            <button onClick={() => setShowProfile(true)} className="underline underline-offset-2 hover:text-amber-950">
              profile
            </button>{' '}
            when you're back.
          </div>
        )}
        {loading ? (
          <div className="p-6 text-center text-sm text-gray-400">Loading…</div>
        ) : (
          <>
            {active && <ActivePanel task={active} onChanged={load} />}

            <div className="mb-4 text-xs font-medium uppercase tracking-wide text-gray-400">Assigned tasks</div>
            {!pending.length ? (
              <EmptyState>
                {active
                  ? 'No other tasks waiting — finish your active one first.'
                  : 'No tasks assigned yet. Check back after your admin uploads the next batch.'}
              </EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {pending.map((t, i) => (
                  <TaskCard key={t.id} task={t} index={i} locked={!!active} onStart={setStartId} />
                ))}
              </div>
            )}

            <div className="mb-4 mt-10 text-xs font-medium uppercase tracking-wide text-gray-400">Completed</div>
            {!done.length ? (
              <EmptyState>Nothing completed yet.</EmptyState>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {done
                  .slice()
                  .reverse()
                  .map((t) => (
                    <div key={t.id} className="rounded-xl border border-gray-100 p-5 opacity-70">
                      <h4 className="mb-2 text-sm font-semibold text-gray-900">{t.name}</h4>
                      <div className="mb-4 font-mono text-xs text-gray-400">Procore # {t.procoreNumber}</div>
                      <div className="flex items-center justify-between">
                        <Chip status="completed">completed</Chip>
                        <span className="font-mono text-xs text-emerald-600">{formatDuration(t.durationMs)}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}
          </>
        )}
      </div>

      <Modal open={!!startId} title="Confirm this is the right task" onClose={() => setStartId(null)}>
        <p className="mb-4 text-sm leading-relaxed text-gray-500">
          Double-check the details below before you start. Once started, it locks and you won't be able to open another
          task until this one is fully completed.
        </p>
        <div className="mb-5 rounded-lg bg-gray-50 p-4">
          <div className="mb-3">
            <div className="text-xs text-gray-400">Task name</div>
            <div className="text-sm font-semibold text-gray-900">{startTask ? startTask.name : ''}</div>
          </div>
          <div>
            <div className="text-xs text-gray-400">Procore #</div>
            <div className="font-mono text-sm text-gray-900">{startTask ? startTask.procoreNumber : ''}</div>
          </div>
        </div>
        <div className="flex gap-2.5">
          <PrimaryBtn onClick={confirmStart}>Yes, start this task</PrimaryBtn>
          <GhostBtn onClick={() => setStartId(null)}>Cancel</GhostBtn>
        </div>
      </Modal>
    </div>
  );
}
