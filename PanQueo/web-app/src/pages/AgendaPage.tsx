import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ChefHat,
  FileText,
  Flame,
  AlertTriangle,
  CheckCircle2,
  ArrowUpRight,
  Package,
} from 'lucide-react';
import { apiFetch, fechaLocalYMD } from '../lib/api';
import { exportComandaCocinaPdf, type ComandaItemResumen } from '../lib/export';
import type { Pedido } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge, type BadgeTone } from '../components/ui/StateViews';

type AgendaView = 'week' | 'day';
type KitchenLoadLevel = 'baja' | 'media' | 'alta';

interface AgendaProduccionResponse {
  fecha_inicio?: string;
  fecha_fin?: string;
  total_pedidos?: number;
  dias?: Array<{
    fecha?: string;
    pedidos?: Array<{
      id_pedido: number;
      cliente?: string;
      estado_entrega?: string;
      costo_total?: number;
      items?: Array<{ nombre_receta?: string; cantidad?: number }>;
    }>;
  }>;
  insumos_consolidados?: Array<{
    id_ingrediente: number;
    nombre_ing: string;
    unidad_medida: string;
    requerido: number;
    disponible: number;
    faltante: number;
    suficiente?: boolean;
  }>;
}

interface DaySummary {
  ymd: string;
  dayName: string;
  dayNumber: string;
  monthShort: string;
  fullLabel: string;
  isToday: boolean;
  pedidos: Pedido[];
  pedidosActivos: Pedido[];
  unidades: number;
  itemsResumen: ComandaItemResumen[];
  carga: KitchenLoadLevel;
}

function parseYMD(ymd: string): Date {
  return new Date(`${ymd}T12:00:00`);
}

function addDaysYMD(ymd: string, days: number): string {
  const d = parseYMD(ymd);
  d.setDate(d.getDate() + days);
  return fechaLocalYMD(d);
}

function getMondayYMD(ymd: string): string {
  const d = parseYMD(ymd);
  const dow = d.getDay(); // 0=Sun..6=Sat
  const diff = dow === 0 ? -6 : 1 - dow;
  d.setDate(d.getDate() + diff);
  return fechaLocalYMD(d);
}

function getKitchenLoad(activeOrdersCount: number, units: number): KitchenLoadLevel {
  if (activeOrdersCount === 0 || (activeOrdersCount <= 2 && units <= 10)) return 'baja';
  if (activeOrdersCount <= 5 && units <= 25) return 'media';
  return 'alta';
}

const LOAD_META: Record<
  KitchenLoadLevel,
  { label: string; tone: BadgeTone; barClass: string; pct: number }
> = {
  baja: { label: 'Carga baja', tone: 'ok', barClass: 'bg-emerald-600', pct: 32 },
  media: { label: 'Carga media', tone: 'warn', barClass: 'bg-[#ffc107]', pct: 66 },
  alta: { label: 'Carga alta', tone: 'err', barClass: 'bg-[#ba1a1a]', pct: 100 },
};

const statusTone = (est: string): BadgeTone => {
  if (est === 'Listo' || est === 'Entregado') return 'ok';
  if (est === 'En Cocina') return 'info';
  if (est === 'Cancelado') return 'err';
  return 'warn';
};

export function AgendaPage() {
  const { esAdminODev, hasRole } = useAuth();
  const { showToast } = useToast();

  const todayYMD = useMemo(() => fechaLocalYMD(), []);
  const [viewMode, setViewMode] = useState<AgendaView>('week');
  const [anchorDate, setAnchorDate] = useState<string>(todayYMD);
  const [exportingDate, setExportingDate] = useState<string | null>(null);

  const canViewProduccionReport = esAdminODev || hasRole('cocinero');

  const { rangeStart, rangeEnd, dateList, rangeLabel } = useMemo(() => {
    if (viewMode === 'day') {
      const d = parseYMD(anchorDate);
      const label = d.toLocaleDateString('es-VE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      return {
        rangeStart: anchorDate,
        rangeEnd: anchorDate,
        dateList: [anchorDate],
        rangeLabel: label.charAt(0).toUpperCase() + label.slice(1),
      };
    }

    const monday = getMondayYMD(anchorDate);
    const list = Array.from({ length: 7 }, (_, i) => addDaysYMD(monday, i));
    const startD = parseYMD(list[0]);
    const endD = parseYMD(list[6]);
    const startStr = startD.toLocaleDateString('es-VE', { day: 'numeric', month: 'short' });
    const endStr = endD.toLocaleDateString('es-VE', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
    return {
      rangeStart: list[0],
      rangeEnd: list[6],
      dateList: list,
      rangeLabel: `${startStr} – ${endStr}`,
    };
  }, [viewMode, anchorDate]);

  const pedidosQuery = useQuery({
    queryKey: ['agenda-pedidos', rangeStart, rangeEnd],
    queryFn: async () => {
      const params = new URLSearchParams({
        fecha_desde: rangeStart,
        fecha_hasta: rangeEnd,
        limit: '200',
      });
      const res = await apiFetch<{ pedidos?: Pedido[] }>(`/pedidos?${params.toString()}`);
      return res.data?.pedidos ?? [];
    },
  });

  const agendaReportQuery = useQuery({
    queryKey: ['agenda-produccion-report', rangeStart, rangeEnd],
    enabled: canViewProduccionReport,
    queryFn: async () => {
      const params = new URLSearchParams({
        fecha_inicio: rangeStart,
        fecha_fin: rangeEnd,
      });
      const res = await apiFetch<AgendaProduccionResponse>(
        `/reportes/agenda-produccion?${params.toString()}`,
      );
      return res.data ?? {};
    },
  });

  const daysData: DaySummary[] = useMemo(() => {
    const allPedidos = pedidosQuery.data ?? [];
    const reportDaysMap = new Map(
      (agendaReportQuery.data?.dias ?? [])
        .filter((d) => d.fecha)
        .map((d) => [String(d.fecha).slice(0, 10), d.pedidos ?? []]),
    );

    return dateList.map((ymd) => {
      const d = parseYMD(ymd);
      const dayNameRaw = d.toLocaleDateString('es-VE', { weekday: 'short' }).replace('.', '');
      const dayName = dayNameRaw.charAt(0).toUpperCase() + dayNameRaw.slice(1);
      const dayNumber = String(d.getDate());
      const monthShort = d.toLocaleDateString('es-VE', { month: 'short' }).replace('.', '');
      const fullRaw = d.toLocaleDateString('es-VE', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      const fullLabel = fullRaw.charAt(0).toUpperCase() + fullRaw.slice(1);

      const pedidos = allPedidos.filter(
        (p) => String(p.fecha_entrega ?? '').slice(0, 10) === ymd,
      );
      const pedidosActivos = pedidos.filter((p) => p.estado_entrega !== 'Cancelado');

      const reportPedidos = reportDaysMap.get(ymd) ?? [];
      const reportById = new Map(reportPedidos.map((rp) => [rp.id_pedido, rp]));

      const itemAgg = new Map<string, { cantidad: number; pedidosIds: Set<number> }>();
      let unidades = 0;

      for (const p of pedidosActivos) {
        const detalles = p.DetallePedidos ?? p.detalle ?? [];
        if (detalles.length > 0) {
          for (const det of detalles) {
            const qty = parseFloat(String(det.cantidad ?? 0)) || 0;
            if (qty <= 0) continue;
            const nombre = det.Receta?.nombre_receta || `Receta #${det.id_receta}`;
            unidades += qty;
            const entry = itemAgg.get(nombre) ?? { cantidad: 0, pedidosIds: new Set<number>() };
            entry.cantidad += qty;
            entry.pedidosIds.add(p.id_pedido);
            itemAgg.set(nombre, entry);
          }
        } else {
          const rp = reportById.get(p.id_pedido);
          if (rp?.items && rp.items.length > 0) {
            for (const item of rp.items) {
              const qty = Number(item.cantidad ?? 0) || 0;
              if (qty <= 0) continue;
              const nombre = item.nombre_receta || 'Producto';
              unidades += qty;
              const entry = itemAgg.get(nombre) ?? { cantidad: 0, pedidosIds: new Set<number>() };
              entry.cantidad += qty;
              entry.pedidosIds.add(p.id_pedido);
              itemAgg.set(nombre, entry);
            }
          }
        }
      }

      const itemsResumen: ComandaItemResumen[] = [...itemAgg.entries()]
        .map(([nombre_receta, v]) => ({
          nombre_receta,
          cantidad: Math.round(v.cantidad * 100) / 100,
          pedidos_count: v.pedidosIds.size,
        }))
        .sort((a, b) => b.cantidad - a.cantidad);

      const carga = getKitchenLoad(pedidosActivos.length, unidades);

      return {
        ymd,
        dayName,
        dayNumber,
        monthShort,
        fullLabel,
        isToday: ymd === todayYMD,
        pedidos,
        pedidosActivos,
        unidades: Math.round(unidades * 100) / 100,
        itemsResumen,
        carga,
      };
    });
  }, [dateList, pedidosQuery.data, agendaReportQuery.data, todayYMD]);

  const kpis = useMemo(() => {
    const totalPedidos = daysData.reduce((s, d) => s + d.pedidosActivos.length, 0);
    const totalUnidades =
      Math.round(daysData.reduce((s, d) => s + d.unidades, 0) * 100) / 100;
    const diasCargaAlta = daysData.filter((d) => d.carga === 'alta').length;
    const faltantes = (agendaReportQuery.data?.insumos_consolidados ?? []).filter(
      (i) => (i.faltante ?? 0) > 0,
    ).length;
    return { totalPedidos, totalUnidades, diasCargaAlta, faltantes };
  }, [daysData, agendaReportQuery.data]);

  const handleNavigate = (direction: -1 | 0 | 1) => {
    if (direction === 0) {
      setAnchorDate(todayYMD);
      return;
    }
    const step = viewMode === 'week' ? 7 : 1;
    setAnchorDate((prev) => addDaysYMD(prev, direction * step));
  };

  const handleExportComanda = async (day: DaySummary) => {
    if (day.pedidosActivos.length === 0) {
      showToast('No hay pedidos programados para generar comanda en este día', 'info');
      return;
    }
    setExportingDate(day.ymd);
    try {
      await exportComandaCocinaPdf(day.fullLabel, day.itemsResumen, day.pedidosActivos);
      showToast(`Comanda PDF generada (${day.ymd})`, 'success');
    } catch {
      showToast('No se pudo generar la comanda PDF', 'error');
    } finally {
      setExportingDate(null);
    }
  };

  const selectedDayForTopButton =
    viewMode === 'day'
      ? daysData[0]
      : daysData.find((d) => d.isToday) ?? daysData.find((d) => d.pedidosActivos.length > 0) ?? daysData[0];

  const isLoading = pedidosQuery.isLoading;
  const isError = pedidosQuery.isError;
  const insumosConsolidados = agendaReportQuery.data?.insumos_consolidados ?? [];

  return (
    <div className="space-y-4 pq-enter">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* View Toggle */}
          <div
            className="inline-flex rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] p-1"
            role="group"
            aria-label="Modo de vista de agenda"
          >
            <button
              type="button"
              onClick={() => setViewMode('week')}
              className={`h-8 px-3 rounded-lg text-xs font-bold transition ${
                viewMode === 'week'
                  ? 'bg-[#ffc107] text-[#261a00]'
                  : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
              }`}
            >
              Vista Semanal
            </button>
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`h-8 px-3 rounded-lg text-xs font-bold transition ${
                viewMode === 'day'
                  ? 'bg-[#ffc107] text-[#261a00]'
                  : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
              }`}
            >
              Vista Diaria
            </button>
          </div>

          {/* Date Navigation */}
          <div className="inline-flex items-center gap-1 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] p-1">
            <button
              type="button"
              onClick={() => handleNavigate(-1)}
              aria-label={viewMode === 'week' ? 'Semana anterior' : 'Día anterior'}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[var(--pq-on-surface)] hover:bg-[var(--pq-surface-1)] inline-flex items-center gap-1 transition"
            >
              <ChevronLeft className="w-4 h-4" aria-hidden="true" />
              <span className="hidden sm:inline">Anterior</span>
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(0)}
              className="h-8 px-3 rounded-lg text-xs font-bold text-[var(--pq-accent-text)] hover:bg-[var(--pq-surface-1)] transition"
            >
              Hoy
            </button>
            <button
              type="button"
              onClick={() => handleNavigate(1)}
              aria-label={viewMode === 'week' ? 'Semana siguiente' : 'Día siguiente'}
              className="h-8 px-2.5 rounded-lg text-xs font-semibold text-[var(--pq-on-surface)] hover:bg-[var(--pq-surface-1)] inline-flex items-center gap-1 transition"
            >
              <span className="hidden sm:inline">Siguiente</span>
              <ChevronRight className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          <div className="pq-num font-display font-bold text-sm text-[var(--pq-on-surface)] px-1">
            {rangeLabel}
          </div>
        </div>

        {/* Comanda PDF CTA */}
        {selectedDayForTopButton && (
          <button
            type="button"
            disabled={
              exportingDate !== null || selectedDayForTopButton.pedidosActivos.length === 0
            }
            onClick={() => void handleExportComanda(selectedDayForTopButton)}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 disabled:opacity-50 transition shrink-0"
          >
            <FileText className="w-4 h-4" aria-hidden="true" />
            {exportingDate === selectedDayForTopButton.ymd
              ? 'Generando Comanda...'
              : 'Comanda PDF del Día'}
          </button>
        )}
      </div>

      {/* Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="pq-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
            Pedidos programados
          </div>
          <div className="pq-num font-display font-bold text-xl text-[var(--pq-on-surface)] mt-1">
            {kpis.totalPedidos}
          </div>
        </div>
        <div className="pq-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
            Unidades a hornear
          </div>
          <div className="pq-num font-display font-bold text-xl text-[var(--pq-accent-text)] mt-1">
            {kpis.totalUnidades}
          </div>
        </div>
        <div className="pq-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
            Días carga alta
          </div>
          <div
            className={`pq-num font-display font-bold text-xl mt-1 ${
              kpis.diasCargaAlta > 0
                ? 'text-[var(--pq-danger-text)]'
                : 'text-[var(--pq-success-text)]'
            }`}
          >
            {kpis.diasCargaAlta}
          </div>
        </div>
        <div className="pq-card rounded-2xl p-3.5">
          <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
            Insumos faltantes
          </div>
          <div
            className={`pq-num font-display font-bold text-xl mt-1 ${
              kpis.faltantes > 0
                ? 'text-[var(--pq-danger-text)]'
                : 'text-[var(--pq-success-text)]'
            }`}
          >
            {canViewProduccionReport ? kpis.faltantes : '—'}
          </div>
        </div>
      </div>

      {/* Main Agenda Body */}
      {isLoading ? (
        <LoadingCards count={viewMode === 'week' ? 4 : 2} />
      ) : isError ? (
        <ErrorState
          message="No se pudo cargar la agenda de producción y entregas."
          onRetry={() => {
            void pedidosQuery.refetch();
            if (canViewProduccionReport) void agendaReportQuery.refetch();
          }}
        />
      ) : viewMode === 'week' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-3.5">
          {daysData.map((day) => {
            const loadMeta = LOAD_META[day.carga];
            return (
              <section
                key={day.ymd}
                className={`pq-card rounded-2xl p-4 flex flex-col gap-3 ${
                  day.isToday ? 'ring-2 ring-[#ffc107]' : ''
                }`}
              >
                {/* Day Header */}
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setAnchorDate(day.ymd);
                      setViewMode('day');
                    }}
                    className="text-left group"
                    title="Abrir vista diaria"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="font-display font-bold text-sm text-[var(--pq-on-surface)] group-hover:text-[var(--pq-accent-text)] transition">
                        {day.dayName} {day.dayNumber} {day.monthShort}
                      </span>
                      {day.isToday && (
                        <span className="px-1.5 py-0.5 rounded-md bg-[#ffc107] text-[#261a00] text-[10px] font-bold">
                          HOY
                        </span>
                      )}
                    </div>
                    <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)] mt-0.5">
                      {day.pedidosActivos.length} pedido(s) · {day.unidades} uds
                    </div>
                  </button>
                  <StatusBadge tone={loadMeta.tone}>{loadMeta.label}</StatusBadge>
                </div>

                {/* Kitchen Load Bar */}
                <div
                  className="h-1.5 w-full rounded-full bg-[var(--pq-surface-2)] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={day.pedidosActivos.length === 0 ? 0 : loadMeta.pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Carga de cocina ${day.dayName} ${day.dayNumber}: ${loadMeta.label}`}
                >
                  <div
                    className={`h-full rounded-full transition-all ${loadMeta.barClass}`}
                    style={{ width: `${day.pedidosActivos.length === 0 ? 0 : loadMeta.pct}%` }}
                  />
                </div>

                {/* Orders List */}
                {day.pedidos.length === 0 ? (
                  <div className="flex-1 rounded-xl bg-[var(--pq-surface-1)] p-3 text-xs text-[var(--pq-on-surface-muted)] flex items-center justify-center text-center min-h-[76px]">
                    Sin entregas programadas
                  </div>
                ) : (
                  <ul className="space-y-2 flex-1">
                    {day.pedidos.map((o) => {
                      const cName = o.Cliente
                        ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim()
                        : 'Sin cliente';
                      const detalles = o.DetallePedidos ?? o.detalle ?? [];
                      const udsPedido = detalles.reduce(
                        (s, d) => s + (parseFloat(String(d.cantidad ?? 0)) || 0),
                        0,
                      );
                      return (
                        <li key={o.id_pedido}>
                          <Link
                            to={`/pedidos?pedido=${o.id_pedido}`}
                            className="block rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:border-[#ffc107] p-2.5 transition group"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="pq-num font-display font-bold text-xs text-[var(--pq-accent-text)] inline-flex items-center gap-1">
                                #{o.id_pedido}
                                <ArrowUpRight
                                  className="w-3 h-3 opacity-60 group-hover:opacity-100"
                                  aria-hidden="true"
                                />
                              </span>
                              <StatusBadge tone={statusTone(o.estado_entrega)}>
                                {o.estado_entrega}
                              </StatusBadge>
                            </div>
                            <div className="text-xs font-semibold text-[var(--pq-on-surface)] truncate mt-1">
                              {cName}
                            </div>
                            <div className="pq-num flex items-center justify-between text-[11px] text-[var(--pq-on-surface-muted)] mt-1">
                              <span>{udsPedido > 0 ? `${udsPedido} uds` : 'Ver detalle'}</span>
                              <MoneyDisplay usd={o.costo_total} inline />
                            </div>
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                )}

                {/* Day Footer Action */}
                <button
                  type="button"
                  disabled={day.pedidosActivos.length === 0 || exportingDate !== null}
                  onClick={() => void handleExportComanda(day)}
                  className="mt-auto w-full h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:bg-[#ffc107] hover:text-[#261a00] hover:border-[#ffc107] disabled:opacity-45 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition"
                >
                  <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                  {exportingDate === day.ymd ? 'Generando...' : 'Comanda PDF'}
                </button>
              </section>
            );
          })}
        </div>
      ) : (
        /* Vista Diaria */
        (() => {
          const day = daysData[0];
          const loadMeta = LOAD_META[day.carga];
          return day.pedidos.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Sin producción programada para este día"
              message={`No hay pedidos con entrega el ${day.fullLabel}.`}
              actionLabel="Ver Vista Semanal"
              onAction={() => setViewMode('week')}
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Pedidos del día */}
              <div className="lg:col-span-2 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="font-display font-bold text-base text-[var(--pq-on-surface)]">
                    Pedidos del día ({day.pedidos.length})
                  </h2>
                  <StatusBadge tone={loadMeta.tone}>
                    <Flame className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                    {loadMeta.label} · {day.unidades} uds
                  </StatusBadge>
                </div>

                <div className="space-y-2.5">
                  {day.pedidos.map((o) => {
                    const cName = o.Cliente
                      ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim()
                      : 'Sin cliente';
                    const detalles = o.DetallePedidos ?? o.detalle ?? [];
                    return (
                      <Link
                        key={o.id_pedido}
                        to={`/pedidos?pedido=${o.id_pedido}`}
                        className="pq-card pq-card-interactive block rounded-2xl p-4 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="pq-num font-display font-bold text-base text-[var(--pq-accent-text)]">
                              #{o.id_pedido}
                            </span>
                            <StatusBadge tone={statusTone(o.estado_entrega)}>
                              {o.estado_entrega}
                            </StatusBadge>
                            <span className="text-sm font-semibold text-[var(--pq-on-surface)]">
                              {cName}
                            </span>
                          </div>
                          <div className="pq-num font-display font-bold text-sm text-right">
                            <MoneyDisplay usd={o.costo_total} />
                          </div>
                        </div>

                        {detalles.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {detalles.map((det, idx) => (
                              <span
                                key={det.id_detalle ?? idx}
                                className="pq-num inline-flex items-center gap-1 rounded-lg bg-[var(--pq-surface-1)] border border-[var(--pq-border)] px-2.5 py-1 text-xs"
                              >
                                <strong className="text-[var(--pq-accent-text)]">
                                  {parseFloat(String(det.cantidad ?? 0))}×
                                </strong>
                                <span>
                                  {det.Receta?.nombre_receta || `Receta #${det.id_receta}`}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>

              {/* Resumen a Hornear */}
              <aside className="pq-card rounded-2xl p-4 space-y-3 h-fit">
                <div className="flex items-center gap-2">
                  <ChefHat className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
                  <h2 className="font-display font-bold text-sm text-[var(--pq-on-surface)]">
                    Resumen a Hornear
                  </h2>
                </div>

                {day.itemsResumen.length === 0 ? (
                  <p className="text-xs text-[var(--pq-on-surface-muted)]">
                    Sin detalle de recetas para los pedidos de este día.
                  </p>
                ) : (
                  <ul className="divide-y divide-[var(--pq-border)]">
                    {day.itemsResumen.map((item) => (
                      <li
                        key={item.nombre_receta}
                        className="py-2.5 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-[var(--pq-on-surface)] truncate">
                            {item.nombre_receta}
                          </div>
                          {item.pedidos_count != null && (
                            <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)]">
                              En {item.pedidos_count} pedido(s)
                            </div>
                          )}
                        </div>
                        <span className="pq-num px-2.5 py-1 rounded-lg bg-[#ffc107] text-[#261a00] font-display font-bold text-xs shrink-0">
                          {item.cantidad} uds
                        </span>
                      </li>
                    ))}
                  </ul>
                )}

                <button
                  type="button"
                  disabled={day.pedidosActivos.length === 0 || exportingDate !== null}
                  onClick={() => void handleExportComanda(day)}
                  className="w-full h-10 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs inline-flex items-center justify-center gap-1.5 hover:brightness-95 disabled:opacity-50 transition"
                >
                  <FileText className="w-4 h-4" aria-hidden="true" />
                  {exportingDate === day.ymd ? 'Generando Comanda...' : 'Comanda PDF del Día'}
                </button>
              </aside>
            </div>
          );
        })()
      )}

      {/* Insumos Consolidados (desde GET /api/reportes/agenda-produccion) */}
      {canViewProduccionReport && insumosConsolidados.length > 0 && (
        <section className="pq-card rounded-2xl p-4 space-y-3">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
              <h2 className="font-display font-bold text-sm text-[var(--pq-on-surface)]">
                Insumos Consolidados para Cocina ({rangeLabel})
              </h2>
            </div>
            <span className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
              {insumosConsolidados.length} ingrediente(s)
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="pq-num w-full text-xs">
              <thead className="border-b border-[var(--pq-border)] text-[var(--pq-on-surface-muted)]">
                <tr>
                  <th className="py-2 pr-3 text-left">Ingrediente</th>
                  <th className="py-2 px-3 text-right">Requerido</th>
                  <th className="py-2 px-3 text-right">Disponible</th>
                  <th className="py-2 pl-3 text-right">Estado</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--pq-border)]">
                {insumosConsolidados.map((ins) => {
                  const falta = ins.faltante > 0;
                  return (
                    <tr key={ins.id_ingrediente}>
                      <td className="py-2 pr-3 font-semibold text-[var(--pq-on-surface)]">
                        {ins.nombre_ing}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {ins.requerido} {ins.unidad_medida}
                      </td>
                      <td className="py-2 px-3 text-right">
                        {ins.disponible} {ins.unidad_medida}
                      </td>
                      <td className="py-2 pl-3 text-right">
                        {falta ? (
                          <StatusBadge tone="err">
                            <AlertTriangle className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                            Faltan {ins.faltante} {ins.unidad_medida}
                          </StatusBadge>
                        ) : (
                          <StatusBadge tone="ok">
                            <CheckCircle2 className="w-3 h-3 mr-1 inline" aria-hidden="true" />
                            Suficiente
                          </StatusBadge>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
