import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  LayoutDashboard,
  ClipboardList,
  CalendarDays,
  Users,
  Boxes,
  CakeSlice,
  ShoppingCart,
  BarChart3,
  Calculator,
  Bell,
  UserCog,
  ShieldCheck,
  Sun,
  Moon,
  LogOut,
  Menu,
  X,
  RefreshCw,
  Search,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { AlertasResponse } from '../lib/types';
import { apiFetch } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { useCurrency } from '../context/CurrencyContext';
import { TasaModal } from './TasaModal';
import { CommandPalette } from './CommandPalette';

interface NavItem {
  path: string;
  label: string;
  icon: LucideIcon;
  visible: boolean;
  badge?: number;
}

const ROUTE_TITLES: Record<string, string> = {
  '/': 'Dashboard',
  '/pedidos': 'Pedidos',
  '/agenda': 'Agenda de Producción',
  '/inventario': 'Inventario y Lotes',
  '/clientes': 'Clientes',
  '/productos': 'Productos',
  '/compras': 'Listas de Compra',
  '/reportes': 'Reportes',
  '/calculadora': 'Calculadora de Precios',
  '/notificaciones': 'Centro de Alertas',
  '/perfil': 'Perfil y Tasa BCV',
  '/usuarios': 'Usuarios y Roles',
};

interface LayoutProps {
  children: React.ReactNode;
}

export function Layout({ children }: LayoutProps) {
  const location = useLocation();
  const routerNavigate = useNavigate();
  const activePath = location.pathname;
  const { user, logout, esAdminODev, puedeGestionarCatalogo } = useAuth();
  const { isDark, toggleTheme } = useTheme();
  const { mode, rateUsd, rateEur, tasaBase, setTasaBase, cycleMode, fmtRate } = useCurrency();
  const [tasaModalOpen, setTasaModalOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const { data: healthOk } = useQuery({
    queryKey: ['api-health'],
    queryFn: async () => {
      await apiFetch('/health', { skipAuthRedirect: true });
      return true;
    },
    refetchInterval: 60_000,
    retry: false,
  });

  const { data: alertasData } = useQuery({
    queryKey: ['alertas'],
    queryFn: async () => {
      const res = await apiFetch<AlertasResponse>('/inventario/alertas');
      return res.data ?? {};
    },
    refetchInterval: 120_000,
  });

  const alertCount =
    alertasData?.totalAlertas ??
    (alertasData?.proximosAVencer?.length ?? 0) + (alertasData?.stockBajo?.length ?? 0);

  const groups: { title: string; items: NavItem[] }[] = [
    {
      title: 'Operación',
      items: [
        { path: '/', label: 'Dashboard', icon: LayoutDashboard, visible: true },
        { path: '/pedidos', label: 'Pedidos', icon: ClipboardList, visible: true },
        { path: '/agenda', label: 'Agenda', icon: CalendarDays, visible: true },
        { path: '/clientes', label: 'Clientes', icon: Users, visible: true },
      ],
    },
    {
      title: 'Almacén',
      items: [
        { path: '/inventario', label: 'Inventario y Lotes', icon: Boxes, visible: true },
        { path: '/productos', label: 'Productos', icon: CakeSlice, visible: true },
        { path: '/compras', label: 'Listas de Compra', icon: ShoppingCart, visible: puedeGestionarCatalogo },
      ],
    },
    {
      title: 'Gestión',
      items: [
        { path: '/reportes', label: 'Reportes', icon: BarChart3, visible: puedeGestionarCatalogo },
        { path: '/calculadora', label: 'Calculadora', icon: Calculator, visible: true },
        { path: '/notificaciones', label: 'Alertas', icon: Bell, visible: true, badge: alertCount },
        { path: '/perfil', label: 'Perfil y Tasa BCV', icon: UserCog, visible: true },
        { path: '/usuarios', label: 'Usuarios y Roles', icon: ShieldCheck, visible: esAdminODev },
      ],
    },
  ];

  const modeLabel = mode === 'dual' ? 'DUAL' : mode === 'usd' ? 'USD' : 'Bs.';
  const alertLabel = alertCount > 99 ? '99+' : String(alertCount);

  const navigate = (path: string) => {
    setMoreOpen(false);
    routerNavigate(path);
  };

  return (
    <div className="min-h-screen flex bg-[var(--pq-bg)] text-[var(--pq-on-surface)]">
      {/* Sidebar Desktop */}
      <aside className="hidden lg:flex lg:w-64 lg:flex-col lg:fixed lg:inset-y-0 bg-[var(--pq-surface)] border-r border-[var(--pq-border)] z-30">
        <div className="px-4 py-4 border-b border-[var(--pq-border)] flex items-center gap-3">
          <img
            src="/PANQUEO%20ICONO.png"
            alt="Logo PanQueo"
            className="w-10 h-10 rounded-xl object-contain bg-[#ffc107]/15 p-1"
          />
          <div className="min-w-0 flex-1">
            <div className="font-display font-bold text-lg text-[#785900] dark:text-[#fabd00] leading-tight">
              PanQueo
            </div>
            <div className="text-[11px] text-[var(--pq-on-surface-muted)] truncate">
              Gestión de Repostería
            </div>
          </div>
          <img
            src="/SPARKLE.png"
            alt="Mascota Sparkle"
            className="w-8 h-8 rounded-full object-cover border border-[var(--pq-border)]"
          />
        </div>

        <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5" aria-label="Navegación principal">
          {groups.map((group) => {
            const visibleItems = group.items.filter((i) => i.visible);
            if (!visibleItems.length) return null;
            return (
              <div key={group.title}>
                <div className="px-3 mb-1.5 text-[11px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                  {group.title}
                </div>
                <ul className="space-y-1">
                  {visibleItems.map((item) => {
                    const Icon = item.icon;
                    const active = activePath === item.path;
                    return (
                      <li key={item.path}>
                        <Link
                          to={item.path}
                          onClick={() => setMoreOpen(false)}
                          aria-current={active ? 'page' : undefined}
                          className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-semibold transition ${
                            active
                              ? 'bg-[#ffc107] text-[#261a00] shadow-sm'
                              : 'text-[var(--pq-on-surface-muted)] hover:bg-[var(--pq-surface-1)] hover:text-[var(--pq-on-surface)]'
                          }`}
                        >
                          <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                          <span className="flex-1 text-left truncate">{item.label}</span>
                          {item.badge !== undefined && item.badge > 0 && (
                            <span
                              className={`pq-num px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                active
                                  ? 'bg-[#261a00] text-[#ffc107]'
                                  : 'bg-[#ba1a1a] text-white'
                              }`}
                            >
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[var(--pq-border)] space-y-2.5">
          <div className="flex items-center justify-between px-2 text-xs">
            <span className="inline-flex items-center gap-1.5 text-[var(--pq-on-surface-muted)]">
              <span
                className={`w-2 h-2 rounded-full ${healthOk ? 'bg-emerald-500' : 'bg-amber-500'}`}
                aria-hidden="true"
              />
              {healthOk ? 'API Conectada' : 'Verificando API'}
            </span>
            <span className="text-[11px] font-semibold uppercase text-[var(--pq-accent-text)]">
              {user?.rol}
            </span>
          </div>
          <button
            type="button"
            onClick={() => void logout()}
            className="w-full flex items-center justify-center gap-2 rounded-xl border border-[var(--pq-border)] py-2 text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:bg-[var(--pq-surface-1)] hover:text-[var(--pq-danger-text)] transition"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            Cerrar sesión
          </button>
        </div>
      </aside>

      {/* Main Content Wrapper */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0 pb-20 lg:pb-6">
        {/* TopBar */}
        <header className="sticky top-0 z-20 h-16 bg-[var(--pq-surface)]/95 backdrop-blur border-b border-[var(--pq-border)] px-4 lg:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <img
              src="/PANQUEO%20ICONO.png"
              alt="PanQueo"
              className="w-8 h-8 rounded-lg lg:hidden object-contain"
            />
            <h1 className="font-display font-bold text-base sm:text-lg text-[var(--pq-on-surface)] truncate">
              {ROUTE_TITLES[activePath] ?? 'Dashboard'}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Global Search Pill (Ctrl+K) */}
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              data-testid="command-palette-trigger"
              aria-label="Abrir búsqueda rápida (Ctrl+K)"
              title="Búsqueda rápida (Ctrl+K)"
              className="h-9 px-2.5 sm:px-3 rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-1)] flex items-center gap-2 text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)] hover:border-[var(--pq-border-strong)] transition"
            >
              <Search className="w-3.5 h-3.5 text-[var(--pq-accent-text)] shrink-0" aria-hidden="true" />
              <span className="hidden md:inline">Buscar</span>
              <kbd className="hidden md:inline-flex items-center px-1.5 py-0.5 rounded bg-[var(--pq-surface-2)] text-[10px] font-bold text-[var(--pq-on-surface-muted)]">
                Ctrl+K
              </kbd>
            </button>

            {/* BCV Pill Interactiva */}
            <div className="flex items-center rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => (rateUsd ? setTasaBase('usd') : setTasaModalOpen(true))}
                title="Usar tasa USD"
                className={`pq-num px-2.5 py-1 rounded-full font-bold transition ${
                  tasaBase === 'usd'
                    ? 'bg-[#ffc107] text-[#261a00]'
                    : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
                }`}
              >
                $ {fmtRate(rateUsd)}
              </button>
              <button
                type="button"
                onClick={() => (rateEur ? setTasaBase('eur') : setTasaModalOpen(true))}
                title="Usar tasa EUR"
                className={`hidden sm:inline-flex pq-num px-2.5 py-1 rounded-full font-bold transition ${
                  tasaBase === 'eur'
                    ? 'bg-[#ffc107] text-[#261a00]'
                    : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
                }`}
              >
                € {fmtRate(rateEur)}
              </button>
              <button
                type="button"
                onClick={cycleMode}
                title="Alternar visualización DUAL / USD / Bs."
                className="px-2 py-1 rounded-full font-bold text-[11px] text-[var(--pq-accent-text)] hover:bg-[var(--pq-surface-2)]"
              >
                {modeLabel}
              </button>
              <button
                type="button"
                onClick={() => setTasaModalOpen(true)}
                aria-label="Configurar tasa BCV"
                title="Configurar tasa BCV"
                className="p-1.5 rounded-full text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]"
              >
                <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {/* Theme Toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              data-testid="theme-toggle"
              aria-label={isDark ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={isDark ? 'Modo claro' : 'Modo oscuro'}
              className="w-9 h-9 rounded-full border border-[var(--pq-border)] bg-[var(--pq-surface-1)] flex items-center justify-center text-[var(--pq-on-surface)] hover:border-[var(--pq-border-strong)] transition"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-[#fabd00]" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4 text-[#785900]" aria-hidden="true" />
              )}
            </button>

            {/* Bell -> Alertas */}
            <button
              type="button"
              onClick={() => navigate('/notificaciones')}
              data-testid="alerts-bell"
              aria-label={
                alertCount > 0
                  ? `Centro de alertas: ${alertCount} activas`
                  : 'Centro de alertas: sin alertas'
              }
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition ${
                activePath === '/notificaciones'
                  ? 'border-[#ffc107] bg-[#ffc107] text-[#261a00]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-on-surface)] hover:border-[var(--pq-border-strong)]'
              }`}
            >
              <Bell className="w-4 h-4" aria-hidden="true" />
              {alertCount > 0 && (
                <span className="pq-num absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#ba1a1a] text-white text-[10px] font-bold flex items-center justify-center">
                  {alertLabel}
                </span>
              )}
            </button>
          </div>
        </header>

        {/* Page Container */}
        <main className="flex-1 px-4 lg:px-6 py-5 max-w-7xl w-full mx-auto">{children}</main>
      </div>

      {/* BottomNav Mobile */}
      <nav
        aria-label="Navegación móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-[var(--pq-surface)] border-t border-[var(--pq-border)] px-2 py-1.5 flex items-center justify-around"
      >
        {(
          [
            { path: '/', label: 'Inicio', icon: LayoutDashboard },
            { path: '/pedidos', label: 'Pedidos', icon: ClipboardList },
            { path: '/inventario', label: 'Inventario', icon: Boxes },
            { path: '/clientes', label: 'Clientes', icon: Users },
          ] as { path: string; label: string; icon: LucideIcon }[]
        ).map((item) => {
          const Icon = item.icon;
          const active = activePath === item.path;
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => setMoreOpen(false)}
              aria-current={active ? 'page' : undefined}
              className={`flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold transition ${
                active
                  ? 'bg-[#ffc107] text-[#261a00]'
                  : 'text-[var(--pq-on-surface-muted)]'
              }`}
            >
              <Icon className="w-4 h-4" aria-hidden="true" />
              <span>{item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          className="flex flex-col items-center gap-0.5 px-3 py-1.5 rounded-xl text-[11px] font-semibold text-[var(--pq-on-surface-muted)]"
        >
          <Menu className="w-4 h-4" aria-hidden="true" />
          <span>Más</span>
        </button>
      </nav>

      {/* Mobile More Sheet */}
      {moreOpen && (
        <div className="lg:hidden fixed inset-0 z-50 flex items-end">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMoreOpen(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full rounded-t-2xl bg-[var(--pq-surface)] border-t border-[var(--pq-border)] p-4 pb-6 space-y-3 pq-enter">
            <div className="flex items-center justify-between">
              <h2 className="font-display font-bold text-base">Módulos y Gestión</h2>
              <button
                type="button"
                onClick={() => setMoreOpen(false)}
                aria-label="Cerrar menú"
                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--pq-surface-2)]"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {groups
                .flatMap((g) => g.items)
                .filter((i) => i.visible && !['/', '/pedidos', '/inventario', '/clientes'].includes(i.path))
                .map((item) => {
                  const Icon = item.icon;
                  return (
                    <Link
                      key={item.path}
                      to={item.path}
                      onClick={() => setMoreOpen(false)}
                      className="flex items-center gap-2.5 p-3 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-left text-xs font-semibold"
                    >
                      <Icon className="w-4 h-4 text-[var(--pq-accent-text)] shrink-0" aria-hidden="true" />
                      <span className="truncate flex-1">{item.label}</span>
                      {item.badge !== undefined && item.badge > 0 && (
                        <span className="pq-num px-1.5 py-0.5 rounded-full bg-[#ba1a1a] text-white text-[10px]">
                          {item.badge}
                        </span>
                      )}
                    </Link>
                  );
                })}
            </div>
            <button
              type="button"
              onClick={() => void logout()}
              className="w-full py-2.5 rounded-xl border border-[var(--pq-border)] text-xs font-bold text-[var(--pq-danger-text)] flex items-center justify-center gap-2"
            >
              <LogOut className="w-4 h-4" aria-hidden="true" />
              Cerrar sesión
            </button>
          </div>
        </div>
      )}

      <TasaModal open={tasaModalOpen} onClose={() => setTasaModalOpen(false)} />
      <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
    </div>
  );
}
