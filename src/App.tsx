import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/layout/AppShell';
import { RouteErrorBoundary } from './components/ui/RouteErrorBoundary';
import { AuthProvider } from './features/auth/AuthContext';
import { PendingApprovalPage } from './features/auth/PendingApprovalPage';
import { ProfilePage } from './features/auth/ProfilePage';
import { SignInPage } from './features/auth/SignInPage';
import { SignupPage } from './features/auth/SignupPage';
import { MyBookingsPage } from './features/booking/MyBookingsPage';
import { VenueDetailPage } from './features/booking/VenueDetailPage';
import { NotificationsPage } from './features/notifications/NotificationsPage';
import { HomePage } from './features/venues/HomePage';

// Role-specific dashboards are lazy-loaded so customers never download dashboard code
const OwnerDashboardPage = lazy(() => import('./features/owner/OwnerDashboardPage'));
const AdminDashboardPage = lazy(() => import('./features/admin/AdminDashboardPage'));

function RouteLoadingFallback() {
  return (
    <div className="brutal-card" role="status" aria-live="polite">
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
        <span className="spinner" aria-hidden="true" />
        <span className="mono-metric">LOADING SCREEN…</span>
      </div>
    </div>
  );
}

export function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <AppShell>
          <Routes>
            <Route
              path="/"
              element={
                <RouteErrorBoundary routeName="HOME">
                  <HomePage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/signup"
              element={
                <RouteErrorBoundary routeName="SIGN UP">
                  <SignupPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/signin"
              element={
                <RouteErrorBoundary routeName="SIGN IN">
                  <SignInPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/pending-approval"
              element={
                <RouteErrorBoundary routeName="PENDING APPROVAL">
                  <PendingApprovalPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/venues/:id"
              element={
                <RouteErrorBoundary routeName="VENUE DETAIL">
                  <VenueDetailPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/bookings"
              element={
                <RouteErrorBoundary routeName="MY BOOKINGS">
                  <MyBookingsPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/notifications"
              element={
                <RouteErrorBoundary routeName="NOTIFICATIONS">
                  <NotificationsPage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/profile"
              element={
                <RouteErrorBoundary routeName="PROFILE">
                  <ProfilePage />
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/owner/*"
              element={
                <RouteErrorBoundary routeName="OWNER PORTAL">
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <OwnerDashboardPage />
                  </Suspense>
                </RouteErrorBoundary>
              }
            />
            <Route
              path="/admin/*"
              element={
                <RouteErrorBoundary routeName="ADMIN CONSOLE">
                  <Suspense fallback={<RouteLoadingFallback />}>
                    <AdminDashboardPage />
                  </Suspense>
                </RouteErrorBoundary>
              }
            />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </AppShell>
      </AuthProvider>
    </BrowserRouter>
  );
}
