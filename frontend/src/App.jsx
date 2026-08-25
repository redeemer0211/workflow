import React, { useState } from 'react';
import { useAuth } from './context/AuthContext.jsx';
import LoginScreen from './screens/LoginScreen.jsx';
import ProfileScreen from './screens/ProfileScreen.jsx';
import OnboardScreen from './screens/OnboardScreen.jsx';
import AdminScreen from './screens/AdminScreen.jsx';
import TLScreen from './screens/TLScreen.jsx';
import UserScreen from './screens/UserScreen.jsx';

// No router library — this app has exactly one public, non-dashboard route
// (the emailed onboarding link), so a single check against
// window.location is simpler than pulling in react-router for one path.
function readOnboardToken() {
  if (window.location.pathname !== '/onboard') return null;
  return new URLSearchParams(window.location.search).get('token');
}

export default function App() {
  const { user, loading, refreshUser } = useAuth();
  const [onboardToken, setOnboardToken] = useState(readOnboardToken);

  if (onboardToken) {
    return (
      <OnboardScreen
        token={onboardToken}
        onComplete={(loggedInUser) => {
          refreshUser(loggedInUser);
          window.history.replaceState({}, '', '/');
          setOnboardToken(null);
        }}
      />
    );
  }

  if (loading) {
    return <div className="flex min-h-screen items-center justify-center bg-white text-gray-400">Loading…</div>;
  }
  if (!user) return <LoginScreen />;
  if (user.role !== 'admin' && !user.profileComplete) return <ProfileScreen />;
  if (user.role === 'admin') return <AdminScreen />;
  if (user.role === 'tl') return <TLScreen />;
  return <UserScreen />;
}
