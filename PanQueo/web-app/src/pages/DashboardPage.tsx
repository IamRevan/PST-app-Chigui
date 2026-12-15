import { useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  ClipboardList,
  AlertTriangle,
  Wallet,
  CalendarCheck,
  Clock,
  PackageOpen,
  ChefHat,
  ArrowRight,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, fechaLocalYMD } from '../lib/api';
import type { AlertasResponse, AppTab, Pedido } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useTheme } from '../context/ThemeContext';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

interface DashboardPageProps {
  onNavigate: (tab: AppTab) => void;
  onOpenOrder?: (orderId: number) => void;
}

export function DashboardPage({ onNavigate, onOpenOrder }: DashboardPageProps) {
  const { user } = useAuth();
  const { isDark } = useTheme();

  const pedidosQuery = useQuery({
    queryKey: ['pedidos', 'dashboard'],
    queryFn: async () => {
      const res = await apiFetch<{ pedidos?: Pedido[] }>('/pedidos?limit=100');
      return res.data?.pedidos ?? [];
    },
  });

  const alertasQuery = useQuery({
    queryKey: ['alertas'],
    queryFn: async () => {
      const res = await apiFetch<AlertasResponse>('/inventario/alertas');
      return res.data ?? {};
    },
  });

  const formattedDate = useMemo(() => {
    try {
      const s = new Intl.DateTimeFormat('es-VE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }).format(new Date());
      return s.charAt(0).toUpperCase() + s.slice(1);
    } catch {
      return fechaLocalYMD();
    }
  }, []);

  const pedidos = pedidosQuery.data ?? [];
  const alertas = alertasQuery.data ?? {};
  const hoy = fechaLocalYMD();

  const stats = useMemo(() => {
    const activos = pedidos.filter(
      (p) => p.estado_entrega !== 'Entregado' && p.estado_entrega !== 'Cancelado',
    );
    const enCocina = pedidos.filter((p) => p.estado_entrega === 'En Cocina').length;
    const porCobrar = pedidos
      .filter((p) => p.estado_pago !== 'Pagado' && p.estado_entrega !== 'Cancelado')
      .reduce(
        (sum, p) =>
          sum + Math.max(0, (parseFloat(String(p.costo_total || 0)) || 0) - (parseFloat(String(p.monto_abonado || 0)) || 0)),
        0,
      );
    const entregaHoy = pedidos.filter(
      (p) => p.estado_entrega !== 'Cancelado' && (p.fecha_entrega || '').slice(0, 10) === hoy,
    ).length;

    return {
      activosCount: activos.length,
      enCocina,
      porCobrar,
      entregaHoy,
      produccionActiva: activos.filter((p) =>
        ['Por Preparar', 'En Cocina', 'Listo'].includes(p.estado_entrega),
      ),
    };
  }, [pedidos, hoy]);

  const chartData = useMemo(() => {
    const states = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'];
    const colors = ['#ffc107', '#1565c0', '#2e7d32', '#785900'];
    return states.map((estado, i) => {
      const subset = pedidos.filter((p) => p.estado_entrega === estado);
      const monto = subset.reduce((s, p) => s + (parseFloat(String(p.costo_total || 0)) || 0), 0);
      return {
        estado,
        cantidad: subset.length,
        monto: Number(monto.toFixed(2)),
        color: colors[i],
      };
    });
  }, [pedidos]);

  const stockBajo = alertas.stockBajo ?? [];
  const proximosAVencer = alertas.proximosAVencer ?? [];
  const totalAlertasStock = stockBajo.length;

  return (
    <div className="space-y-6 pq-enter">
      {/* Saludo + fecha */}
      <section className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-2">
        <div>
          <h2 className="font-display font-bold text-2xl sm:text-3xl text-[#785900] dark:text-[#fabd00]">
            {user?.nombre ? `¡Hola, ${user.nombre}!` : '¡Hola!'}
          </h2>
          <p className="text-sm text-[var(--pq-on-surface-muted)] mt-0.5">{formattedDate}</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onNavigate('orders')}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#ffc107] text-[#261a00] px-4 py-2 text-xs font-bold shadow-sm hover:brightness-95 transition"
          >
            <ChefHat className="w-4 h-4" aria-hidden="true" />
            Gestionar pedidos
          </button>
        </div>
      </section>

      {/* 4 KPIs clicables */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3.5" aria-label="Indicadores principales">
        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
              Pedidos activos
            </span>
            <span className="w-8 h-8 rounded-xl bg-[var(--pq-warn-bg)] text-[var(--pq-accent-text)] flex items-center justify-center">
              <ClipboardList className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-on-surface)]">
            {pedidosQuery.isLoading ? '—' : stats.activosCount}
          </div>
          <div className="text-xs font-semibold text-[var(--pq-accent-text)]">
            {stats.enCocina} en cocina
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notificaciones')}
          className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
              Stock bajo
            </span>
            <span className="w-8 h-8 rounded-xl bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)] flex items-center justify-center">
              <AlertTriangle className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-danger-text)]">
            {alertasQuery.isLoading ? '—' : totalAlertasStock}
          </div>
          <div className="text-xs text-[var(--pq-on-surface-muted)]">
            {proximosAVencer.length} lotes por vencer
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
              Por cobrar
            </span>
            <span className="w-8 h-8 rounded-xl bg-[var(--pq-info-bg)] text-[var(--pq-info-text)] flex items-center justify-center">
              <Wallet className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="font-display font-bold text-xl text-[var(--pq-on-surface)]">
            {pedidosQuery.isLoading ? '—' : <MoneyDisplay usd={stats.porCobrar} />}
          </div>
          <div className="text-xs text-[var(--pq-on-surface-muted)]">Saldo pendiente</div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('orders')}
          className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
              Entrega hoy
            </span>
            <span className="w-8 h-8 rounded-xl bg-[var(--pq-success-bg)] text-[var(--pq-success-text)] flex items-center justify-center">
              <CalendarCheck className="w-4 h-4" aria-hidden="true" />
            </span>
          </div>
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-success-text)]">
            {pedidosQuery.isLoading ? '—' : stats.entregaHoy}
          </div>
          <div className="text-xs text-[var(--pq-on-surface-muted)]">Programados hoy</div>
        </button>
      </section>

      {/* Gráfico Recharts + Panel Lateral Alertas FEFO */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 space-y-5">
          {/* Gráfico Recharts */}
          <section className="pq-card rounded-2xl p-5" aria-label="Distribución de pedidos por estado">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="font-display font-bold text-base text-[var(--pq-on-surface)]">
                  Pedidos por estado de producción
                </h3>
                <p className="text-xs text-[var(--pq-on-surface-muted)]">
                  Volumen operativo actual en cocina y despacho
                </p>
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 8, right: 12, left: -12, bottom: 4 }}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(130,118,96,0.18)'}
                  />
                  <XAxis
                    dataKey="estado"
                    tick={{ fill: isDark ? '#c9c2b5' : '#4f4632', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fill: isDark ? '#c9c2b5' : '#4f4632', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: isDark ? '#1e1c17' : '#ffffff',
                      borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(130,118,96,0.25)',
                      borderRadius: '12px',
                      color: isDark ? '#ece7de' : '#1b1c1c',
                      fontSize: '12px',
                    }}
                    formatter={(value: number, name: string) => [
                      name === 'cantidad' ? `${value} pedidos` : `$ ${value}`,
                      name === 'cantidad' ? 'Cantidad' : 'Total USD',
                    ]}
                  />
                  <Bar dataKey="cantidad" radius={[8, 8, 0, 0]} maxBarSize={54}>
                    {chartData.map((entry) => (
                      <Cell key={entry.estado} fill={entry.color} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* Producción Activa */}
          <section className="pq-card rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[var(--pq-on-surface)]">
                Producción Activa
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-xs font-bold text-[var(--pq-accent-text)] inline-flex items-center gap-1 hover:underline"
              >
                Ver todos <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {pedidosQuery.isLoading ? (
              <LoadingCards count={2} />
            ) : pedidosQuery.isError ? (
              <ErrorState
                message="Error al cargar la producción activa."
                onRetry={() => void pedidosQuery.refetch()}
              />
            ) : stats.produccionActiva.length === 0 ? (
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-6 text-center text-sm text-[var(--pq-on-surface-muted)]">
                No hay pedidos en preparación actualmente.
              </div>
            ) : (
              <div className="space-y-2.5">
                {stats.produccionActiva.slice(0, 8).map((o) => {
                  const clientName = o.Cliente
                    ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim()
                    : 'Cliente general';
                  const tone =
                    o.estado_entrega === 'Listo'
                      ? 'ok'
                      : o.estado_entrega === 'En Cocina'
                        ? 'info'
                        : 'warn';
                  return (
                    <button
                      key={o.id_pedido}
                      type="button"
                      onClick={() =>
                        onOpenOrder ? onOpenOrder(o.id_pedido) : onNavigate('orders')
                      }
                      className="w-full rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:border-[var(--pq-border-strong)] p-3.5 flex items-center justify-between gap-3 text-left transition"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="pq-num font-display font-bold text-sm text-[var(--pq-accent-text)]">
                            #{o.id_pedido}
                          </span>
                          <span className="font-semibold text-sm text-[var(--pq-on-surface)] truncate">
                            {clientName}
                          </span>
                        </div>
                        <div className="text-xs text-[var(--pq-on-surface-muted)] mt-0.5">
                          <MoneyDisplay usd={o.costo_total} inline />
                        </div>
                      </div>
                      <StatusBadge tone={tone}>{o.estado_entrega}</StatusBadge>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* Panel Lateral Alertas FEFO */}
        <aside className="lg:col-span-5">
          <div className="pq-card rounded-2xl p-5 space-y-3.5">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-base text-[var(--pq-on-surface)]">
                Alertas FEFO y Stock
              </h3>
              <button
                type="button"
                onClick={() => onNavigate('notificaciones')}
                className="text-xs font-bold text-[var(--pq-accent-text)] inline-flex items-center gap-1 hover:underline"
              >
                Centro de alertas <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            {alertasQuery.isLoading ? (
              <LoadingCards count={2} />
            ) : proximosAVencer.length === 0 && stockBajo.length === 0 ? (
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-6 text-center flex flex-col items-center gap-2">
                <CheckCircle2 className="w-7 h-7 text-[var(--pq-success-text)]" aria-hidden="true" />
                <p className="text-sm font-semibold text-[var(--pq-on-surface)]">Todo al día</p>
                <p className="text-xs text-[var(--pq-on-surface-muted)]">
                  Inventario saludable: sin lotes próximos a vencer ni insumos en mínimo.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {proximosAVencer.slice(0, 4).map((a) => {
                  const ing = typeof a.ingrediente === 'object' ? a.ingrediente : null;
                  const nombre =
                    ing?.nombre_ing || (typeof a.ingrediente === 'string' ? a.ingrediente : 'Ingrediente');
                  const unidad = ing?.unidad_medida || '';
                  const dias = Number(a.diasRestantes ?? 0);
                  return (
                    <button
                      key={`venc-${a.id_lote}`}
                      type="button"
                      onClick={() => onNavigate('inventory')}
                      className="w-full rounded-xl border border-[var(--pq-danger-text)]/25 bg-[var(--pq-error-container)]/35 p-3 flex items-center gap-3 text-left hover:brightness-95 transition"
                    >
                      <Clock className="w-4 h-4 text-[var(--pq-danger-text)] shrink-0" aria-hidden="true" />
                      <div className="min-w-0 flex-1">
                        <div className="text-sm font-semibold text-[var(--pq-on-surface)] truncate">
                          {nombre}
                        </div>
                        <div className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                          Lote #{a.id_lote} · {parseFloat(String(a.cantidad || 0))} {unidad}
                        </div>
                      </div>
                      <StatusBadge tone="err">
                        {dias <= 0 ? 'Vence hoy' : `En ${dias}d`}
                      </StatusBadge>
                    </button>
                  );
                })}

                {stockBajo.slice(0, 4).map((item) => (
                  <button
                    key={`low-${item.id_ingrediente}`}
                    type="button"
                    onClick={() => onNavigate('inventory')}
                    className="w-full rounded-xl border border-[#ffc107]/35 bg-[var(--pq-warn-bg)]/45 p-3 flex items-center gap-3 text-left hover:brightness-95 transition"
                  >
                    <PackageOpen className="w-4 h-4 text-[var(--pq-warn-text)] shrink-0" aria-hidden="true" />
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold text-[var(--pq-on-surface)] truncate">
                        {item.nombre_ing}
                      </div>
                      <div className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                        Stock {parseFloat(String(item.stock_actual || 0))} / mín.{' '}
                        {parseFloat(String(item.stock_minimo || 0))} {item.unidad_medida}
                      </div>
                    </div>
                    <StatusBadge tone="warn">Stock bajo</StatusBadge>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
