import { useEffect, useState } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { QueryClientProvider } from '@tanstack/react-query';
import { queryClient } from '@/store/queryStore';
import { ProtectedRoute } from '@/components/auth/ProtectedRoute';
import { AppShell } from '@/components/layout/AppShell';
import { Toast } from '@/components/layout/Toast';
import { useAuthStore } from '@/store/authStore';
import { BiometricUnlock } from '@/components/auth/BiometricUnlock';
import { hasEnrolledBiometric } from '@/lib/operatorUnlock';
import { isOperatorUnlocked } from '@/lib/operatorSeal';
import { ABSOLUTE_SESSION_MS, IDLE_TIMEOUT_MS } from '@/lib/constants';
import { LoginPage as Login } from '@/pages/LoginPage';
import { DashboardOverviewPage as Dashboard } from '@/pages/DashboardOverviewPage';
import { DevicesPage as Devices } from '@/pages/DevicesPage';
import { DeviceDetailPage as DeviceDetail } from '@/pages/DeviceDetailPage';
import { TasksPage as Tasks } from '@/pages/TasksPage';
import { LootVaultPage as Loot } from '@/pages/LootVaultPage';
import { AuditPage as Audit } from '@/pages/AuditPage';
import { DeadmanPage as Deadman } from '@/pages/DeadmanPage';
import { ApkBuilderPage as ApkBuilder } from '@/pages/ApkBuilderPage';
import { Settings } from '@/pages/Settings';
import { DeviceOwnerPage as DeviceOwner } from '@/pages/DeviceOwnerPage';
import { ApprovalsPage as Approvals } from '@/pages/ApprovalsPage';
import { MdmPoliciesPage as MdmPolicies } from '@/pages/MdmPoliciesPage';
import { GeofencePage as Geofence } from '@/pages/GeofencePage';
import { TenantsPage as Tenants } from '@/pages/TenantsPage';
import { EmmPage as Emm } from '@/pages/EmmPage';
import { ZeroTouchPage as ZeroTouch } from '@/pages/ZeroTouchPage';
import { ArtifactsPage as Artifacts } from '@/pages/ArtifactsPage';

function SessionWatchdog() {
  const isAuthenticated = useAuthStore((s) => Boolean(s.token));
  const lastActivityAt = useAuthStore((s) => s.lastActivityAt);
  const touchActivity = useAuthStore((s) => s.touchActivity);
  const logout = useAuthStore((s) => s.logout);

  useEffect(() => {
    if (!isAuthenticated) return;

    const activityEvents: Array<keyof WindowEventMap> = [
      'mousedown',
      'keydown',
      'scroll',
      'touchstart',
      'mousemove',
    ];

    let lastTouch = Date.now();
    const handleActivity = () => {
      const now = Date.now();
      if (now - lastTouch > 15_000) {
        lastTouch = now;
        touchActivity(now);
      }
    };

    for (const evt of activityEvents) {
      window.addEventListener(evt, handleActivity, { passive: true });
    }

    const timer = window.setInterval(() => {
      const state = useAuthStore.getState();
      const now = Date.now();
      const idleFor = now - (state.lastActivityAt || now);
      if (idleFor >= IDLE_TIMEOUT_MS) {
        logout(`Session expired after ${Math.round(IDLE_TIMEOUT_MS / 60_000)} minutes of inactivity`);
        return;
      }
      if (state.sessionStartedAt && now - state.sessionStartedAt >= ABSOLUTE_SESSION_MS) {
        logout('Session expired: 12-hour limit reached. Sign in again.');
      }
    }, 15_000);

    return () => {
      for (const evt of activityEvents) {
        window.removeEventListener(evt, handleActivity);
      }
      window.clearInterval(timer);
    };
  }, [isAuthenticated, lastActivityAt, touchActivity, logout]);

  return null;
}

function OperatorUnlockGate() {
  const { pathname } = useLocation();
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = window.setInterval(() => setTick((t) => t + 1), 30_000);
    return () => window.clearInterval(id);
  }, []);

  if (pathname === '/login' || isOperatorUnlocked()) return null;

  return (
    <BiometricUnlock
      mode={hasEnrolledBiometric() ? 'unlock' : 'enroll'}
      onDone={() => setTick((t) => t + 1)}
    />
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter>
        <SessionWatchdog />
        <OperatorUnlockGate />
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppShell />
              </ProtectedRoute>
            }
          >
            <Route index element={<Dashboard />} />
            <Route path="devices" element={<Devices />} />
            <Route path="devices/:id" element={<DeviceDetail />} />
            <Route path="tasks" element={<Tasks />} />
            <Route path="apk" element={<ApkBuilder />} />
            <Route path="loot" element={<Loot />} />
            <Route path="audit" element={<Audit />} />
            <Route path="deadman" element={<Deadman />} />
            <Route path="device-owner" element={<DeviceOwner />} />
            <Route path="approvals" element={<Approvals />} />
            <Route path="mdm-policies" element={<MdmPolicies />} />
            <Route path="geofences" element={<Geofence />} />
            <Route path="tenants" element={<Tenants />} />
            <Route path="emm" element={<Emm />} />
            <Route path="zero-touch" element={<ZeroTouch />} />
            <Route path="artifacts" element={<Artifacts />} />
            <Route path="settings" element={<Settings />} />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        <Toast />
      </BrowserRouter>
    </QueryClientProvider>
  );
}

export default App;