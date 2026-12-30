
import React, { Component, ReactNode, ErrorInfo } from 'react';
import ReactDOM from 'react-dom/client';
import './src/index.css';
import App from './App';
import { captureInitialStoreContent } from './src/components/InitialStoreContent';
import { normalizedStoreUrl, readStoreRoute } from './src/domain/storeRoutes';
import { registerAllShopPwa } from './src/pwa/pwaClient';
import { initializeNativeRuntime, isNativeAllShopApp, notifyNativeAppReady } from './src/native/nativeRuntime';
import { startRequiredBuildUpdates } from './src/pwa/requiredBuild';

initializeNativeRuntime();
startRequiredBuildUpdates(isNativeAllShopApp);
if (!isNativeAllShopApp) {
  const registerOffline = () => window.setTimeout(registerAllShopPwa, 1500);
  if (document.readyState === 'complete') registerOffline();
  else window.addEventListener('load', registerOffline, { once: true });
}

// A aplicação de administração tem uma instalação PWA independente.
// Se um sistema operativo reutilizar por engano a janela da loja, enviamo-lo
// imediatamente para a entrada exclusiva do admin.
const handleAdminPwaLaunch = () => {
  const params = new URLSearchParams(window.location.search);
  if (params.get('source') === 'admin-pwa') {
    window.location.replace('/admin?source=admin-pwa');
    return true;
  }

  return false;
};

// Legacy product fragments are migrated without reloading or losing referrals.
if (!handleAdminPwaLaunch() && !isNativeAllShopApp) {
  const target = normalizedStoreUrl(window.location);
  if (target) window.history.replaceState(window.history.state, '', target);
}

// Error Boundary para capturar crashes e evitar ecrã branco
interface ErrorBoundaryProps {
  children?: ReactNode;
}

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = {
      hasError: false,
      error: null,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error("Uncaught error:", error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div style={{ padding: '20px', textAlign: 'center', fontFamily: 'sans-serif', marginTop: '50px' }}>
          <h1 style={{ color: '#e11d48' }}>Algo correu mal 😔</h1>
          <button 
            onClick={() => window.location.reload()}
            style={{ marginTop: '20px', padding: '10px 20px', background: '#3b82f6', color: 'white', border: 'none', borderRadius: '5px', cursor: 'pointer' }}
          >
            Tentar Novamente
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error("Could not find root element to mount to");
}

captureInitialStoreContent(rootElement, readStoreRoute(window.location));

const root = ReactDOM.createRoot(rootElement);
function StoreMounted() {
  React.useLayoutEffect(() => { document.documentElement.dataset.storeReady = 'true'; }, []);
  return null;
}
root.render(
  <React.StrictMode>
    <StoreMounted />
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>
);

window.requestAnimationFrame(() => void notifyNativeAppReady());
