import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Clock, PackageOpen, CheckCircle2, ArrowRight } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { AlertasResponse } from '../lib/types';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

type NotifFilter = 'all' | 'expiring' | 'low';

export function NotificationsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState<NotifFilter>('all');

  const alertasQuery = useQuery({
    queryKey: ['alertas'],
    queryFn: async () => {
      const res = await apiFetch<AlertasResponse>('/inventario/alertas');
      return res.data ?? {};
    },
  });

  const venc = alertasQuery.data?.proximosAVencer ?? [];
  const bajo = alertasQuery.data?.stockBajo ?? [];
  const criticos = venc.filter((a) => Number(a.diasRestantes ?? 0) <= 3).length;

  const visibleVenc = filter === 'all' || filter === 'expiring' ? venc : [];
  const visibleBajo = filter === 'all' || filter === 'low' ? bajo : [];

  return (
    <div className="space-y-5 pq-enter">
      {/* 3 KPIs */}
      <div className="grid grid-cols-3 gap-3">
        <div className="pq-card rounded-2xl p-4 text-center">
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-danger-text)]">
            {criticos}
          </div>
          <div className="text-xs font-semibold text-[var(--pq-on-surface-muted)] mt-0.5">
            Críticos (&le; 3d)
          </div>
        </div>
        <div className="pq-card rounded-2xl p-4 text-center">
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-warn-text)]">
            {venc.length}
          </div>
          <div className="text-xs font-semibold text-[var(--pq-on-surface-muted)] mt-0.5">
            Por vencer
          </div>
        </div>
        <div className="pq-card rounded-2xl p-4 text-center">
          <div className="pq-num font-display font-bold text-2xl text-[var(--pq-accent-text)]">
            {bajo.length}
          </div>
          <div className="text-xs font-semibold text-[var(--pq-on-surface-muted)] mt-0.5">
            Stock bajo
          </div>
        </div>
      </div>

      {/* Filtros */}
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrar alertas">
        {(
          [
            { id: 'all', label: 'Todas' },
            { id: 'expiring', label: 'Próximos a vencer' },
            { id: 'low', label: 'Stock bajo' },
          ] as { id: NotifFilter; label: string }[]
        ).map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            className={`h-9 px-3.5 rounded-full text-xs font-bold border transition ${
              filter === f.id
                ? 'bg-[#ffc107] text-[#261a00] border-[#ffc107]'
                : 'bg-[var(--pq-surface)] text-[var(--pq-on-surface-muted)] border-[var(--pq-border)] hover:border-[var(--pq-border-strong)]'
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Lista de alertas */}
      {alertasQuery.isLoading ? (
        <LoadingCards count={4} />
      ) : alertasQuery.isError ? (
        <ErrorState
          message="No se pudieron cargar las alertas."
          onRetry={() => void alertasQuery.refetch()}
        />
      ) : visibleVenc.length + visibleBajo.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title={venc.length + bajo.length === 0 ? 'Todo al día' : 'Sin alertas en esta categoría'}
          message={
            venc.length + bajo.length === 0
              ? 'Cocina e inventario bajo control.'
              : 'Prueba seleccionar "Todas" para ver otras alertas activas.'
          }
          actionLabel={venc.length + bajo.length > 0 ? 'Ver todas' : undefined}
          onAction={venc.length + bajo.length > 0 ? () => setFilter('all') : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {visibleVenc.map((a) => {
            const ing = typeof a.ingrediente === 'object' ? a.ingrediente : null;
            const nombre =
              ing?.nombre_ing || (typeof a.ingrediente === 'string' ? a.ingrediente : 'Ingrediente');
            const unidad = ing?.unidad_medida || '';
            const dias = Number(a.diasRestantes ?? 0);
            const isCrit = dias <= 3;
            const fecha = a.fechaVencimiento
              ? new Date(a.fechaVencimiento).toLocaleDateString('es-VE')
              : '—';
            const Icon = isCrit ? AlertCircle : Clock;
            return (
              <button
                key={`v-${a.id_lote}`}
                type="button"
                onClick={() => navigate('/inventario')}
                className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isCrit
                        ? 'bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)]'
                        : 'bg-[var(--pq-warn-bg)] text-[var(--pq-warn-text)]'
                    }`}
                  >
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold text-sm truncate">{nombre}</div>
                    <div className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                      Lote #{a.id_lote} · {parseFloat(String(a.cantidad || 0))} {unidad}
                    </div>
                  </div>
                  <StatusBadge tone={isCrit ? 'err' : 'warn'}>
                    {dias <= 0 ? 'Vence hoy' : `${dias}d restantes`}
                  </StatusBadge>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--pq-on-surface-muted)] pt-2 border-t border-[var(--pq-border)]">
                  <span className="pq-num">Vence: {fecha}</span>
                  <span className="font-bold text-[var(--pq-accent-text)] inline-flex items-center gap-1">
                    Ver en Inventario <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}

          {visibleBajo.map((item) => {
            const stock = parseFloat(String(item.stock_actual || 0));
            const min = parseFloat(String(item.stock_minimo || 0));
            const isOut = stock <= 0;
            return (
              <button
                key={`b-${item.id_ingrediente}`}
                type="button"
                onClick={() => navigate('/inventario')}
                className="pq-card pq-card-interactive rounded-2xl p-4 text-left flex flex-col gap-3"
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                      isOut
                        ? 'bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)]'
                        : 'bg-[var(--pq-warn-bg)] text-[var(--pq-warn-text)]'
                    }`}
                  >
                    <PackageOpen className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="font-display font-bold text-sm truncate">{item.nombre_ing}</div>
                    <div className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                      Disponible: {stock} {item.unidad_medida} · Mín: {min} {item.unidad_medida}
                    </div>
                  </div>
                  <StatusBadge tone={isOut ? 'err' : 'warn'}>
                    {isOut ? 'Sin Stock' : 'Stock Bajo'}
                  </StatusBadge>
                </div>
                <div className="flex items-center justify-between text-xs text-[var(--pq-on-surface-muted)] pt-2 border-t border-[var(--pq-border)]">
                  <span>Reposición recomendada</span>
                  <span className="font-bold text-[var(--pq-accent-text)] inline-flex items-center gap-1">
                    Ver en Inventario <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
