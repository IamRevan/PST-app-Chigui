import { useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ThemeProvider } from './context/ThemeContext';
import { ToastProvider } from './context/ToastContext';
import { AuthProvider, useAuth } from './context/AuthContext';
import { CurrencyProvider } from './context/CurrencyContext';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { OrdersPage } from './pages/OrdersPage';
import { InventoryPage } from './pages/InventoryPage';
import { ClientsPage } from './pages/ClientsPage';
import { ProductsPage } from './pages/ProductsPage';
import { ComprasPage } from './pages/ComprasPage';
import { ReportsPage } from './pages/ReportsPage';
import { CalculatorPage } from './pages/CalculatorPage';
import { NotificationsPage } from './pages/NotificationsPage';
import { ProfilePage } from './pages/ProfilePage';
import { UsersPage } from './pages/UsersPage';
import type { AppTab } from './lib/types';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

function AuthenticatedShell() {
  const { isAuthenticated, isLoading } = useAuth();
  const [activeTab, setActiveTab] = useState<AppTab>('dashboard');
  const [pendingOrderId, setPendingOrderId] = useState<number | null>(null);

  if (isLoading) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-3 bg-[var(--pq-bg)] text-[var(--pq-on-surface)]">
        <img
          src="/PANQUEO%20ICONO.png"
          alt="PanQueo"
          className="w-16 h-16 rounded-2xl object-contain animate-pulse"
        />
        <p className="text-sm font-semibold text-[var(--pq-on-surface-muted)]">
          Cargando PanQueo...
        </p>
      </div>
    );
  }

  return (
    <CurrencyProvider enabled={isAuthenticated}>
      {!isAuthenticated ? (
        <LoginPage />
      ) : (
        <Layout activeTab={activeTab} onSelectTab={setActiveTab}>
          {activeTab === 'dashboard' && (
            <DashboardPage
              onNavigate={setActiveTab}
              onOpenOrder={(orderId) => {
                setPendingOrderId(orderId);
                setActiveTab('orders');
              }}
            />
          )}
          {activeTab === 'orders' && (
            <OrdersPage
              initialOrderId={pendingOrderId}
              onClearInitialOrder={() => setPendingOrderId(null)}
            />
          )}
          {activeTab === 'inventory' && <InventoryPage />}
          {activeTab === 'clients' && <ClientsPage />}
          {activeTab === 'productos' && <ProductsPage />}
          {activeTab === 'compras' && <ComprasPage />}
          {activeTab === 'reportes' && <ReportsPage />}
          {activeTab === 'calculadora' && <CalculatorPage />}
          {activeTab === 'notificaciones' && <NotificationsPage onNavigate={setActiveTab} />}
          {activeTab === 'profile' && <ProfilePage />}
          {activeTab === 'usuarios' && <UsersPage />}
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
            <AuthenticatedShell />
          </AuthProvider>
        </ToastProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

export default App;
