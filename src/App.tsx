import React, { Suspense, lazy } from 'react';
import { ToastContainer } from './components/common/Toast';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { LoadingState } from './components/common/StateViews';
import { LoginView } from './components/auth/LoginView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { useToasts } from './hooks/useToasts';

const VerificationGateView = lazy(() =>
  import('./components/auth/VerificationGateView').then((mod) => ({
    default: mod.VerificationGateView,
  }))
);
const AuthenticatedPortal = lazy(() => import('./components/portal/AuthenticatedPortal'));

const PortalShell: React.FC = () => {
  const {
    identity,
    isAuthenticated,
    isEmailVerified,
    isInstitutionallyVerified,
    isLoading,
    logout,
  } = useAuth();
  const { toasts, addToast, dismissToast } = useToasts();

  if (isLoading) {
    return (
      <div className="min-h-screen bg-[#09285C] flex flex-col items-center justify-center text-white font-sans gap-3">
        <div className="w-10 h-10 rounded-full border-3 border-[#E9B52E] border-t-transparent animate-spin" />
        <p className="text-xs font-semibold tracking-wider uppercase text-blue-200">
          Verifying Secure Session...
        </p>
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <LoginView onSuccessToast={(title, msg) => addToast(title, msg, 'success')} />
      </>
    );
  }

  if (!isEmailVerified || !isInstitutionallyVerified || !identity) {
    return (
      <>
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        <Suspense fallback={<LoadingState label="Loading verification status..." />}>
          <VerificationGateView />
        </Suspense>
      </>
    );
  }

  return (
    <>
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      <Suspense fallback={<LoadingState label="Loading MSGI One Portal..." />}>
        <AuthenticatedPortal
          key={identity.uid}
          identity={identity}
          onAddToast={addToast}
          onLogout={() => {
            void logout().then(() => {
              addToast('Signed Out', 'Your session has been terminated.', 'info');
            });
          }}
        />
      </Suspense>
    </>
  );
};

export function App() {
  return (
    <ErrorBoundary>
      <AuthProvider>
        <PortalShell />
      </AuthProvider>
    </ErrorBoundary>
  );
}

export default App;
