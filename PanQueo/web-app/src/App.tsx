import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { Layout } from './components/Layout';

const LoginPage = lazy(() => import('./pages/LoginPage').then((m) => ({ default: m.LoginPage })));
const DashboardPage = lazy(() => import('./pages/DashboardPage').then((m) => ({ default: m.DashboardPage })));
const OrdersPage = lazy(() => import('./pages/OrdersPage').then((m) => ({ default: m.OrdersPage })));
const AgendaPage = lazy(() => import('./pages/AgendaPage').then((m) => ({ default: m.AgendaPage })));
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const ClientsPage = lazy(() => import('./pages/ClientsPage').then((m) => ({ default: m.ClientsPage })));
const ProductsPage = lazy(() => import('./pages/ProductsPage').then((m) => ({ default: m.ProductsPage })));
const ComprasPage = lazy(() => import('./pages/ComprasPage').then((m) => ({ default: m.ComprasPage })));
const ReportsPage = lazy(() => import('./pages/ReportsPage').then((m) => ({ default: m.ReportsPage })));
const CalculatorPage = lazy(() => import('./pages/CalculatorPage').then((m) => ({ default: m.CalculatorPage })));
const NotificationsPage = lazy(() => import('./pages/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('./pages/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const UsersPage = lazy(() => import('./pages/UsersPage').then((m) => ({ default: m.UsersPage })));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function PageLoader({ fullScreen = false }: { fullScreen?: boolean }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`${
        fullScreen ? 'min-h-screen bg-[var(--pq-bg)]' : 'min-h-[40vh]'
      } flex flex-col items-center justify-center gap-3 text-[var(--pq-on-surface)]`}
    >
      <img
        src="/PANQUEO%20ICONO.png"
        alt="PanQueo"
        className="w-12 h-12 rounded-2xl object-contain bg-[#ffc107]/15 p-1.5 animate-pulse"
      />
      <p className="text-sm font-semibold text-[var(--pq-on-surface-muted)]">
        Cargando PanQueo...
      </p>
    </div>
  );
}

function AuthenticatedShell() {
  const { isAuthenticated, isLoading } = useAuth();

  if (isLoading) {
    return <PageLoader fullScreen />;
  }

  return (
    <CurrencyProvider enabled={isAuthenticated}>
      {!isAuthenticated ? (
        <Suspense fallback={<PageLoader fullScreen />}>
          <LoginPage />
        </Suspense>
      ) : (
        <Layout>
          <Suspense fallback={<PageLoader />}>
            <Routes>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/pedidos" element={<OrdersPage />} />
              <Route path="/agenda" element={<AgendaPage />} />
              <Route path="/inventario" element={<InventoryPage />} />
              <Route path="/clientes" element={<ClientsPage />} />
              <Route path="/productos" element={<ProductsPage />} />
              <Route path="/compras" element={<ComprasPage />} />
              <Route path="/reportes" element={<ReportsPage />} />
              <Route path="/calculadora" element={<CalculatorPage />} />
              <Route path="/notificaciones" element={<NotificationsPage />} />
              <Route path="/perfil" element={<ProfilePage />} />
              <Route path="/usuarios" element={<UsersPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Suspense>
        </Layout>
      )}
    </CurrencyProvider>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ToastProvider>
          <AuthProvider>
            <BrowserRouter>
              <AuthenticatedShell />
            </BrowserRouter>
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
