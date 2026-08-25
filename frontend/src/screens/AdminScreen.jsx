import React, { useState } from 'react';
import { LogOut, UserCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { Topbar } from '../components/Topbar.jsx';
import { Tabs } from '../components/Tabs.jsx';
import { GhostBtn } from '../components/Buttons.jsx';
import ProfileSettingsScreen from './ProfileSettingsScreen.jsx';
import AdminTeamTab from './AdminTeamTab.jsx';
import UploadTasksTab from './UploadTasksTab.jsx';
import AdminAllTasksTab from './AdminAllTasksTab.jsx';
import AdminCompletionsTab from './AdminCompletionsTab.jsx';
import ActivityLogTab from './ActivityLogTab.jsx';
import AdminApiKeysTab from './AdminApiKeysTab.jsx';

export default function AdminScreen() {
  const { user, logout } = useAuth();
  const [tab, setTab] = useState('team');
  const [showProfile, setShowProfile] = useState(false);

  if (showProfile) {
    return <ProfileSettingsScreen onBack={() => setShowProfile(false)} />;
  }

  return (
    <div className="min-h-screen bg-white text-gray-900">
      <Topbar
        badge="A"
        title="Workflow"
        sub={'Admin · ' + (user.fullName || user.username)}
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
            You're currently marked as <strong>on leave</strong>. Update this from your{' '}
            <button onClick={() => setShowProfile(true)} className="underline underline-offset-2 hover:text-amber-950">
              profile
            </button>{' '}
            when you're back.
          </div>
        )}
        <Tabs
          tabs={[
            { key: 'team', label: 'Team' },
            { key: 'upload', label: 'Upload tasks' },
            { key: 'alltasks', label: 'All tasks' },
            { key: 'completions', label: 'Completions' },
            { key: 'activity', label: 'Activity log' },
            { key: 'apikeys', label: 'API keys' },
          ]}
          active={tab}
          onChange={setTab}
        />
        {tab === 'team' && <AdminTeamTab />}
        {tab === 'upload' && <UploadTasksTab />}
        {tab === 'alltasks' && <AdminAllTasksTab />}
        {tab === 'completions' && <AdminCompletionsTab />}
        {tab === 'activity' && <ActivityLogTab />}
        {tab === 'apikeys' && <AdminApiKeysTab />}
      </div>
    </div>
  );
}
