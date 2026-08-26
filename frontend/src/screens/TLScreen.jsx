import React, { useState } from 'react';
import { LogOut, UserCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { GhostBtn } from '../components/Buttons.jsx';
import ProfileSettingsScreen from './ProfileSettingsScreen.jsx';
import TLPendingTab from './TLPendingTab.jsx';
import TLHistoryTab from './TLHistoryTab.jsx';
import UploadTasksTab from './UploadTasksTab.jsx';
import ActivityLogTab from './ActivityLogTab.jsx';
import CompletionsTab from './CompletionsTab.jsx';

export default function TLScreen() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('pending');
  const [showProfile, setShowProfile] = useState(false);

  if (showProfile) {
    return <ProfileSettingsScreen onBack={() => setShowProfile(false)} />;
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Topbar
        badge="TL"
        badgeClass="bg-violet-50 text-violet-700"
        title="Workflow"
        sub={'Team lead · ' + (user.fullName || user.username)}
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
            You're currently marked as <strong>on leave</strong>. If every team lead is on leave at the same time, tasks
            employees submit for approval pause automatically until one of you returns and reviews them. Update this from
            your{' '}
            <button onClick={() => setShowProfile(true)} className="underline underline-offset-2 hover:text-amber-950">
              profile
            </button>{' '}
            when you're back.
          </div>
        )}
        <Tabs
          tabs={[
            { key: 'pending', label: 'Pending approval' },
            { key: 'history', label: 'My approvals' },
            { key: 'completions', label: 'Completions' },
            { key: 'upload', label: 'Upload tasks' },
            { key: 'activity', label: 'Activity log' },
            
          ]}
          active={tab}
          onChange={setTab}
        />
        {tab === 'pending' && <TLPendingTab />}
        {tab === 'history' && <TLHistoryTab />}
        {tab === 'completions' && <CompletionsTab />}
        {tab === 'upload' && <UploadTasksTab />}
        {tab === 'activity' && <ActivityLogTab />}
      </div>
    </div>
  );
}
