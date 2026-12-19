import { useEffect, useState } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { subscribeAuth, type AuthState } from './lib/sync';
import { LoadingScreen, LoginScreen, NewPasswordScreen } from './components/AuthScreens';
import { Layout } from './components/Layout';
import { ToastHost } from './components/ui';
import Dashboard from './pages/Dashboard';
import ProfilePage from './pages/Profile';
import TargetsPage from './pages/Targets';
import FoodLog from './pages/FoodLog';
import Products from './pages/Products';
import Scanner from './pages/Scanner';
import PortionCalculator from './pages/PortionCalculator';
import Workouts from './pages/Workouts';
import Energy from './pages/Energy';
import ProgressPage from './pages/Progress';
import SettingsPage from './pages/Settings';
import AdminPage from './pages/Admin';
import HelpPage from './pages/Help';

// Shows the sign-in screen when accounts (Supabase) are configured; otherwise
// the app runs in local-only mode. The tree is keyed by the user id so that all
// live queries re-subscribe to that account's own local database.
export default function App() {
  const [auth, setAuth] = useState<AuthState | null>(null);
  useEffect(() => subscribeAuth(setAuth), []);
  if (!auth || !auth.ready) return <LoadingScreen />;
  if (auth.configured && !auth.user) return <><LoginScreen /><ToastHost /></>;
  if (auth.recovery) return <NewPasswordScreen />;
  return <MainApp key={auth.user?.id ?? 'local'} />;
}

// HashRouter keeps deep links working on GitHub Pages (no server-side rewrites).
function MainApp() {
  return (
    <HashRouter>
      <Layout>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/targets" element={<TargetsPage />} />
          <Route path="/food" element={<FoodLog />} />
          <Route path="/products" element={<Products />} />
          <Route path="/scanner" element={<Scanner />} />
          <Route path="/calculator" element={<PortionCalculator />} />
          <Route path="/workouts" element={<Workouts />} />
          <Route path="/energy" element={<Energy />} />
          <Route path="/progress" element={<ProgressPage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/help" element={<HelpPage />} />
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </Layout>
      <ToastHost />
    </HashRouter>
  );
}
