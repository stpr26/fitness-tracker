import { HashRouter, Route, Routes } from 'react-router-dom';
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

// HashRouter keeps deep links working on GitHub Pages (no server-side rewrites).
export default function App() {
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
          <Route path="*" element={<Dashboard />} />
        </Routes>
      </Layout>
      <ToastHost />
    </HashRouter>
  );
}
