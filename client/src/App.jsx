import React, { lazy, Suspense, useEffect } from 'react';
import { BrowserRouter, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext.jsx';
import Navbar from './components/Navbar.jsx';
import Footer from './components/Footer.jsx';
import OnboardingTour from './components/OnboardingTour.jsx';

// Routes are split into their own chunks so the initial load only ships the shell.
const SampleBriefPage = lazy(() => import('./pages/SampleBriefPage.jsx'));
const HomePage = lazy(() => import('./pages/HomePage.jsx'));
const WorkspacePage = lazy(() => import('./pages/WorkspacePage.jsx'));
const HowItWorksPage = lazy(() => import('./pages/HowItWorksPage.jsx'));
const DocumentationPage = lazy(() => import('./pages/DocumentationPage.jsx'));
const SavedBriefsPage = lazy(() => import('./pages/SavedBriefsPage.jsx'));
const DeveloperViewPage = lazy(() => import('./pages/DeveloperViewPage.jsx'));
const ClientViewPage = lazy(() => import('./pages/ClientViewPage.jsx'));
const ClientReviewPage = lazy(() => import('./pages/ClientReviewPage.jsx'));
const SharedStatusPage = lazy(() => import('./pages/SharedStatusPage.jsx'));
const ClientRequestsPage = lazy(() => import('./pages/ClientRequestsPage.jsx'));
const ClientDashboardPage = lazy(() => import('./pages/ClientDashboardPage.jsx'));
const SignInPage = lazy(() => import('./pages/SignInPage.jsx'));
const RegisterPage = lazy(() => import('./pages/RegisterPage.jsx'));

function RouteFallback() {
  return (
    <div className="br-page">
      <div className="br-card" role="status" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center' }}>
        <p>Loading…</p>
      </div>
    </div>
  );
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, [pathname]);
  return null;
}

function ProtectedRoute({ children }) {
  const { currentUser, authLoading, sessionError, retrySession, logout } = useAuth();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="br-page">
        <div className="br-card" role="status" style={{ maxWidth: 560, margin: '40px auto', textAlign: 'center' }}>
          <p>Verifying your sign-in…</p>
        </div>
      </div>
    );
  }

  if (sessionError && !currentUser) {
    return (
      <main className="br-page">
        <div className="br-card br-card-body">
          <h1>Couldn’t check your session</h1>
          <p>Your sign-in is still saved. Retry when the server is back online.</p>
          <div className="br-filter-options">
            <button type="button" className="br-btn br-btn-primary" onClick={retrySession}>Retry</button>
            <button type="button" className="br-btn" onClick={logout}>Sign out</button>
          </div>
        </div>
      </main>
    );
  }

  return currentUser ? children : <Navigate to="/signin" state={{ from: location }} replace />;
}

function OnboardingPrompt() {
  const { currentUser, onboardingPending, completeOnboarding } = useAuth();

  if (!currentUser || !onboardingPending) return null;
  return <OnboardingTour role={currentUser.role} onComplete={completeOnboarding} />;
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <ScrollToTop />
        <div className="br-app-shell">
          <Navbar />
          <div className="br-app-content">
            <Suspense fallback={<RouteFallback />}>
              <Routes>
                <Route path="/" element={<HomePage />} />
                <Route path="/sample" element={<SampleBriefPage />} />
                <Route path="/requests" element={<ClientRequestsPage />} />
                <Route
                  path="/dashboard"
                  element={
                    <ProtectedRoute>
                      <ClientDashboardPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/workspace"
                  element={
                    <ProtectedRoute>
                      <WorkspacePage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/how-it-works" element={<HowItWorksPage />} />
                <Route path="/docs" element={<DocumentationPage />} />
                <Route path="/features" element={<Navigate to="/docs" replace />} />
                <Route
                  path="/briefs"
                  element={
                    <ProtectedRoute>
                      <SavedBriefsPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/project/:id/developer"
                  element={
                    <ProtectedRoute>
                      <DeveloperViewPage />
                    </ProtectedRoute>
                  }
                />
                <Route
                  path="/project/:id/client"
                  element={
                    <ProtectedRoute>
                      <ClientViewPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="/signin" element={<SignInPage />} />
                <Route path="/register" element={<RegisterPage />} />
                <Route path="/review/:id" element={<ProtectedRoute><ClientReviewPage /></ProtectedRoute>} />
                <Route path="/share/:token" element={<SharedStatusPage />} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </div>
          <OnboardingPrompt />
          <Footer />
        </div>
      </AuthProvider>
    </BrowserRouter>
  );
}
