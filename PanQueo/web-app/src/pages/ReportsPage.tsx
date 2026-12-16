import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import {
  BarChart3,
  Calendar,
  Wallet,
  AlertTriangle,
  History,
  CheckCircle2,
  ClipboardCheck,
} from 'lucide-react';
import { apiFetch, fechaLocalYMD } from '../lib/api';
import type { LoteIngrediente, Pedido } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useTheme } from '../context/ThemeContext';
import { ExportButtons } from '../components/ui/ExportButtons';
import { formatOriginalCurrency, MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';
import { formatDualAmount, type ExportTablePayload } from '../lib/export';

type ReportTab =
  | 'produccion'
  | 'agenda'
  | 'cierre-caja'
  | 'mermas'
  | 'trazabilidad'
  | 'historial'
  | 'balance';

interface ProduccionReport {
  totalProducido?: number;
  producidosPorReceta?: Record<string, number>;
}

interface MermasReport {
  totalLotesVencidos?: number;
  mermaTotal?: number;
  mermaValorEstimado?: number;
  lotes?: LoteIngrediente[];
}

interface TrazabilidadReport {
  totalRegistros?: number;
  totalConsumido?: number;
  violacionesFEFO?: number;
  registros?: Array<{
    ingrediente?: string;
    cantidad_consumida?: number;
    fefo?: boolean;
    fecha_consumo?: string;
    lote?: { id_lote?: number; fecha_venc?: string };
    pedido?: { id_pedido?: number };
    lotes_mas_antiguos_omitidos?: Array<{ id_lote?: number } | number>;
  }>;
}

interface BalanceReport {
  totalVentas?: number;
  totalPedidos?: number;
  totalAbonado?: number;
  balancePendiente?: number;
  pagados?: number;
  abonados?: number;
  pendientes?: number;
}

interface CierreCajaReport {
  fecha?: string;
  total_usd?: number;
  total_bs_estimado?: number;
  cantidad_pagos?: number;
  por_metodo?: Array<{
    metodo_pago?: string;
    moneda?: string;
    cantidad?: number;
    total_original?: number;
    total_usd?: number;
  }>;
  pagos?: Array<{
    id_pedido?: number;
    metodo_pago?: string;
    moneda?: string;
    monto_original?: number;
    monto_usd?: number;
    fecha_pago?: string;
    referencia?: string;
  }>;
}

interface AgendaReport {
  fecha_inicio?: string;
  fecha_fin?: string;
  total_pedidos?: number;
  dias?: Array<{
    fecha?: string;
    pedidos?: Array<{
      id_pedido: number;
      estado_entrega?: string;
      costo_total?: number;
      cliente?: string | { nombre?: string; apellido?: string };
      items?: Array<{ nombre_receta?: string; cantidad?: number } | string>;
    }>;
  }>;
  insumos_consolidados?: Array<{
    id_ingrediente: number;
    nombre_ing?: string;
    unidad_medida?: string;
    requerido?: number;
    disponible?: number;
    faltante?: number;
    suficiente?: boolean;
  }>;
}

export function ReportsPage() {
  const { esAdminODev } = useAuth();
  const { tasaTrabajo, monedaTrabajo } = useCurrency();
  const { isDark } = useTheme();
  const [tab, setTab] = useState<ReportTab>('produccion');
  const [cierreFecha, setCierreFecha] = useState(fechaLocalYMD());
  const [agendaDias, setAgendaDias] = useState<1 | 7 | 14>(7);

  const produccionQuery = useQuery({
    queryKey: ['reporte-produccion'],
    enabled: tab === 'produccion',
    queryFn: async () => (await apiFetch<ProduccionReport>('/reportes/produccion')).data ?? {},
  });

  const mermasQuery = useQuery({
    queryKey: ['reporte-mermas'],
    enabled: tab === 'mermas',
    queryFn: async () => (await apiFetch<MermasReport>('/reportes/mermas')).data ?? {},
  });

  const trazQuery = useQuery({
    queryKey: ['reporte-trazabilidad'],
    enabled: tab === 'trazabilidad',
    queryFn: async () =>
      (await apiFetch<TrazabilidadReport>('/reportes/trazabilidad?limit=50')).data ?? {},
  });

  const historialQuery = useQuery({
    queryKey: ['reporte-historial'],
    enabled: tab === 'historial',
    queryFn: async () => {
      const res = await apiFetch<{ pedidos?: Pedido[] }>(
        '/pedidos?estado_entrega=Entregado&limit=200',
      );
      return res.data?.pedidos ?? [];
    },
  });

  const balanceQuery = useQuery({
    queryKey: ['reporte-balance'],
    enabled: tab === 'balance' && esAdminODev,
    queryFn: async () => (await apiFetch<BalanceReport>('/reportes/balance-pedidos')).data ?? {},
  });

  const cierreQuery = useQuery({
    queryKey: ['reporte-cierre', cierreFecha],
    enabled: tab === 'cierre-caja' && esAdminODev,
    queryFn: async () =>
      (await apiFetch<CierreCajaReport>(`/reportes/cierre-caja?fecha=${encodeURIComponent(cierreFecha)}`)).data ?? {},
  });

  const agendaQuery = useQuery({
    queryKey: ['reporte-agenda', agendaDias],
    enabled: tab === 'agenda',
    queryFn: async () => {
      const hoy = new Date();
      const inicio = fechaLocalYMD(hoy);
      const fin = fechaLocalYMD(new Date(hoy.getTime() + (agendaDias - 1) * 86_400_000));
      const res = await apiFetch<AgendaReport>(
        `/reportes/agenda-produccion?fecha_inicio=${encodeURIComponent(inicio)}&fecha_fin=${encodeURIComponent(fin)}`,
      );
      return res.data ?? {};
    },
  });

  const produccionChartData = useMemo(() => {
    const map = produccionQuery.data?.producidosPorReceta ?? {};
    return Object.entries(map)
      .map(([nombre, cantidad]) => ({ nombre, cantidad: Number(cantidad) || 0 }))
      .sort((a, b) => b.cantidad - a.cantidad);
  }, [produccionQuery.data]);

  const balanceChartData = useMemo(() => {
    const b = balanceQuery.data;
    if (!b) return [];
    return [
      { categoria: 'Ventas Totales', monto: Number(b.totalVentas || 0) },
      { categoria: 'Cobrado', monto: Number(b.totalAbonado || 0) },
      { categoria: 'Por Cobrar', monto: Number(b.balancePendiente || 0) },
    ];
  }, [balanceQuery.data]);

  const tabs: { id: ReportTab; label: string; adminOnly?: boolean }[] = [
    { id: 'produccion', label: 'Producción' },
    { id: 'agenda', label: 'Agenda' },
    { id: 'cierre-caja', label: 'Cierre de Caja', adminOnly: true },
    { id: 'mermas', label: 'Mermas FEFO' },
    { id: 'trazabilidad', label: 'Trazabilidad' },
    { id: 'historial', label: 'Entregados' },
    { id: 'balance', label: 'Balance', adminOnly: true },
  ];

  const buildExportPayload = (): ExportTablePayload => {
    const base = {
      tasaBcv: tasaTrabajo,
      monedaBase: monedaTrabajo,
    };

    switch (tab) {
      case 'produccion':
        return {
          ...base,
          title: 'Reporte de Producción',
          filename: `panqueo-produccion-${fechaLocalYMD()}`,
          kpis: [{ label: 'Unidades producidas', value: String(produccionQuery.data?.totalProducido ?? 0) }],
          columns: [
            { header: 'Receta / Producto', key: 'nombre', align: 'left' },
            { header: 'Unidades Producidas', key: 'cantidad', align: 'right' },
          ],
          rows: produccionChartData,
        };

      case 'agenda': {
        const dias = agendaQuery.data?.dias ?? [];
        const rows = dias.flatMap((dia) =>
          (dia.pedidos ?? []).map((p) => {
            const cli =
              typeof p.cliente === 'string'
                ? p.cliente
                : p.cliente
                  ? `${p.cliente.nombre || ''} ${p.cliente.apellido || ''}`.trim()
                  : 'Cliente';
            const { usdText, bsText } = formatDualAmount(p.costo_total, tasaTrabajo);
            return {
              fecha: dia.fecha || '',
              pedido: `#${p.id_pedido}`,
              cliente: cli,
              estado: p.estado_entrega || '',
              totalUsd: usdText,
              totalBs: bsText,
            };
          }),
        );
        return {
          ...base,
          title: `Agenda de Producción (${agendaDias === 1 ? 'Hoy' : `${agendaDias} días`})`,
          subtitle: agendaQuery.data?.fecha_inicio
            ? `${agendaQuery.data.fecha_inicio} → ${agendaQuery.data.fecha_fin}`
            : undefined,
          filename: `panqueo-agenda-${fechaLocalYMD()}`,
          kpis: [
            { label: 'Pedidos programados', value: String(agendaQuery.data?.total_pedidos ?? 0) },
          ],
          columns: [
            { header: 'Fecha', key: 'fecha', align: 'left' },
            { header: 'Pedido', key: 'pedido', align: 'left' },
            { header: 'Cliente', key: 'cliente', align: 'left' },
            { header: 'Estado', key: 'estado', align: 'left' },
            { header: 'Total USD', key: 'totalUsd', align: 'right' },
            { header: 'Total Bs.', key: 'totalBs', align: 'right' },
          ],
          rows,
        };
      }

      case 'cierre-caja': {
        const data = cierreQuery.data;
        const totalUsd = formatDualAmount(data?.total_usd ?? 0, tasaTrabajo);
        const totalBsEst = parseFloat(String(data?.total_bs_estimado || 0)).toLocaleString('es-VE', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        return {
          ...base,
          title: 'Cierre de Caja',
          subtitle: `Fecha de cierre: ${cierreFecha}`,
          filename: `panqueo-cierre-caja-${cierreFecha}`,
          kpis: [
            { label: 'Recaudado USD', value: totalUsd.usdText },
            { label: 'Estimado Bs.', value: `${totalBsEst} Bs.` },
            { label: 'Pagos', value: String(data?.cantidad_pagos ?? 0) },
          ],
          columns: [
            { header: 'Método de Pago', key: 'metodo', align: 'left' },
            { header: 'Moneda', key: 'moneda', align: 'center' },
            { header: 'Cantidad', key: 'cantidad', align: 'right' },
            { header: 'Total Original', key: 'original', align: 'right' },
            { header: 'Equiv. USD', key: 'usd', align: 'right' },
            { header: 'Equiv. Bs.', key: 'bs', align: 'right' },
          ],
          rows: (data?.por_metodo ?? []).map((m) => {
            const { usdText, bsText } = formatDualAmount(m.total_usd ?? 0, tasaTrabajo);
            return {
              metodo: m.metodo_pago || '',
              moneda: m.moneda || 'USD',
              cantidad: m.cantidad ?? 0,
              original: formatOriginalCurrency(m.total_original, m.moneda || 'USD'),
              usd: usdText,
              bs: bsText,
            };
          }),
        };
      }

      case 'mermas': {
        const val = formatDualAmount(mermasQuery.data?.mermaValorEstimado ?? 0, tasaTrabajo);
        return {
          ...base,
          title: 'Reporte de Mermas FEFO',
          filename: `panqueo-mermas-${fechaLocalYMD()}`,
          kpis: [
            { label: 'Lotes vencidos', value: String(mermasQuery.data?.totalLotesVencidos ?? 0) },
            { label: 'Cantidad perdida', value: String(mermasQuery.data?.mermaTotal ?? 0) },
            { label: 'Valor en riesgo', value: `${val.usdText} (${val.bsText})` },
          ],
          columns: [
            { header: 'Ingrediente', key: 'ingrediente', align: 'left' },
            { header: 'Lote', key: 'lote', align: 'left' },
            { header: 'Vencimiento', key: 'vencimiento', align: 'left' },
            { header: 'Stock Perdido', key: 'cantidad', align: 'right' },
          ],
          rows: (mermasQuery.data?.lotes ?? []).map((l) => ({
            ingrediente: l.Ingrediente?.nombre_ing || `Ingrediente #${l.id_ingrediente}`,
            lote: `#${l.id_lote}`,
            vencimiento: String(l.fecha_venc || '').slice(0, 10),
            cantidad: `${parseFloat(String(l.cantidad_actual || 0))} ${l.Ingrediente?.unidad_medida || ''}`.trim(),
          })),
        };
      }

      case 'trazabilidad':
        return {
          ...base,
          title: 'Trazabilidad FEFO',
          filename: `panqueo-trazabilidad-${fechaLocalYMD()}`,
          kpis: [
            { label: 'Consumos FIFO', value: String(trazQuery.data?.totalRegistros ?? 0) },
            { label: 'Total consumido', value: String(trazQuery.data?.totalConsumido ?? 0) },
            { label: 'Violaciones FEFO', value: String(trazQuery.data?.violacionesFEFO ?? 0) },
          ],
          columns: [
            { header: 'Ingrediente', key: 'ingrediente', align: 'left' },
            { header: 'Lote', key: 'lote', align: 'left' },
            { header: 'Origen', key: 'origen', align: 'left' },
            { header: 'Fecha', key: 'fecha', align: 'left' },
            { header: 'Cantidad', key: 'cantidad', align: 'right' },
            { header: 'FEFO', key: 'fefo', align: 'center' },
          ],
          rows: (trazQuery.data?.registros ?? []).map((r) => ({
            ingrediente: r.ingrediente || 'Ingrediente',
            lote: `#${r.lote?.id_lote ?? '?'}`,
            origen: r.pedido ? `Pedido #${r.pedido.id_pedido}` : 'Ajuste manual',
            fecha: String(r.fecha_consumo || '').slice(0, 16).replace('T', ' '),
            cantidad: parseFloat(String(r.cantidad_consumida || 0)),
            fefo: r.fefo ? 'OK' : 'Alerta',
          })),
        };

      case 'historial':
        return {
          ...base,
          title: 'Historial de Pedidos Entregados',
          filename: `panqueo-entregados-${fechaLocalYMD()}`,
          kpis: [{ label: 'Total entregados', value: String((historialQuery.data ?? []).length) }],
          columns: [
            { header: 'Pedido', key: 'pedido', align: 'left' },
            { header: 'Cliente', key: 'cliente', align: 'left' },
            { header: 'Fecha Entrega', key: 'fecha', align: 'left' },
            { header: 'Pago', key: 'pago', align: 'left' },
            { header: 'Total USD', key: 'usd', align: 'right' },
            { header: 'Total Bs.', key: 'bs', align: 'right' },
          ],
          rows: (historialQuery.data ?? []).map((p) => {
            const { usdText, bsText } = formatDualAmount(p.costo_total, tasaTrabajo);
            return {
              pedido: `#${p.id_pedido}`,
              cliente: p.Cliente
                ? `${p.Cliente.nombre || ''} ${p.Cliente.apellido || ''}`.trim()
                : 'Cliente',
              fecha: String(p.fecha_entrega || p.createdAt || '').slice(0, 10),
              pago: p.estado_pago || '',
              usd: usdText,
              bs: bsText,
            };
          }),
        };

      case 'balance': {
        const b = balanceQuery.data;
        return {
          ...base,
          title: 'Balance Financiero',
          filename: `panqueo-balance-${fechaLocalYMD()}`,
          kpis: [
            { label: 'Total pedidos', value: String(b?.totalPedidos ?? 0) },
          ],
          columns: [
            { header: 'Categoría', key: 'categoria', align: 'left' },
            { header: 'Monto USD', key: 'usd', align: 'right' },
            { header: 'Monto Bs.', key: 'bs', align: 'right' },
          ],
          rows: balanceChartData.map((row) => {
            const { usdText, bsText } = formatDualAmount(row.monto, tasaTrabajo);
            return { categoria: row.categoria, usd: usdText, bs: bsText };
          }),
        };
      }
    }
  };

  return (
    <div className="space-y-5 pq-enter">
      {/* Sub-tabs + Export */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Tipos de reporte">
          {tabs
            .filter((t) => !t.adminOnly || esAdminODev)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => setTab(t.id)}
                className={`h-9 px-3.5 rounded-full text-xs font-bold border transition ${
                  tab === t.id
                    ? 'bg-[#ffc107] text-[#261a00] border-[#ffc107]'
                    : 'bg-[var(--pq-surface)] text-[var(--pq-on-surface-muted)] border-[var(--pq-border)] hover:border-[var(--pq-border-strong)]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>
        <ExportButtons buildPayload={buildExportPayload} />
      </div>

      {/* PRODUCCION */}
      {tab === 'produccion' && (
        <div className="space-y-4">
          {produccionQuery.isLoading ? (
            <LoadingCards count={2} />
          ) : produccionQuery.isError ? (
            <ErrorState
              message="No se pudo cargar el reporte de producción."
              onRetry={() => void produccionQuery.refetch()}
            />
          ) : (
            <>
              <div className="pq-card rounded-2xl p-4 flex items-center justify-between">
                <div>
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Unidades producidas
                  </div>
                  <div className="pq-num font-display font-bold text-2xl text-[var(--pq-accent-text)] mt-0.5">
                    {produccionQuery.data?.totalProducido ?? 0}
                  </div>
                </div>
                <BarChart3 className="w-8 h-8 text-[#ffc107]" aria-hidden="true" />
              </div>

              <div className="pq-card rounded-2xl p-5">
                <h3 className="font-display font-bold text-base mb-3">Producción por receta</h3>
                {produccionChartData.length === 0 ? (
                  <EmptyState
                    icon={BarChart3}
                    title="Sin producción"
                    message="Aún no hay producción registrada en cocina."
                  />
                ) : (
                  <div className="h-72 w-full">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={produccionChartData}
                        margin={{ top: 10, right: 12, left: -12, bottom: 20 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(130,118,96,0.18)'}
                        />
                        <XAxis
                          dataKey="nombre"
                          tick={{ fill: isDark ? '#c9c2b5' : '#4f4632', fontSize: 11 }}
                          axisLine={false}
                          tickLine={false}
                        />
                        <YAxis
                          allowDecimals={false}
                          tick={{ fill: isDark ? '#c9c2b5' : '#4f4632', fontSize: 11 }}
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
                          itemStyle={{ color: isDark ? '#ece7de' : '#1b1c1c' }}
                        />
                        <Bar dataKey="cantidad" fill="#ffc107" radius={[8, 8, 0, 0]} maxBarSize={56} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* AGENDA */}
      {tab === 'agenda' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="flex gap-1.5">
              {([1, 7, 14] as const).map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setAgendaDias(d)}
                  className={`h-9 px-3.5 rounded-xl text-xs font-bold border ${
                    agendaDias === d
                      ? 'bg-[#ffc107] text-[#261a00] border-[#ffc107]'
                      : 'bg-[var(--pq-surface)] border-[var(--pq-border)] text-[var(--pq-on-surface-muted)]'
                  }`}
                >
                  {d === 1 ? 'Hoy' : `${d} días`}
                </button>
              ))}
            </div>
            {agendaQuery.data?.fecha_inicio && (
              <span className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                {agendaQuery.data.fecha_inicio} → {agendaQuery.data.fecha_fin}
              </span>
            )}
          </div>

          {agendaQuery.isLoading ? (
            <LoadingCards count={3} />
          ) : agendaQuery.isError ? (
            <ErrorState
              message="No se pudo cargar la agenda de producción."
              onRetry={() => void agendaQuery.refetch()}
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Pedidos programados
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-0.5">
                    {agendaQuery.data?.total_pedidos ?? 0}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Insumos con faltante
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-0.5 text-[var(--pq-danger-text)]">
                    {
                      (agendaQuery.data?.insumos_consolidados ?? []).filter(
                        (i) => i.suficiente === false || parseFloat(String(i.faltante || 0)) > 0,
                      ).length
                    }
                  </div>
                </div>
              </div>

              {(agendaQuery.data?.dias ?? []).length === 0 ? (
                <EmptyState
                  icon={Calendar}
                  title="Sin entregas programadas"
                  message="No hay pedidos programados en este rango de fechas."
                />
              ) : (
                <div className="space-y-3">
                  {(agendaQuery.data?.dias ?? []).map((dia) => (
                    <div key={dia.fecha} className="pq-card rounded-2xl p-4 space-y-2">
                      <div className="pq-num font-display font-bold text-sm text-[var(--pq-accent-text)] flex items-center gap-2">
                        <Calendar className="w-4 h-4" aria-hidden="true" />
                        {dia.fecha} ({dia.pedidos?.length ?? 0})
                      </div>
                      {(dia.pedidos ?? []).map((p) => {
                        const cli =
                          typeof p.cliente === 'string'
                            ? p.cliente
                            : p.cliente
                              ? `${p.cliente.nombre || ''} ${p.cliente.apellido || ''}`.trim()
                              : 'Cliente';
                        return (
                          <div
                            key={p.id_pedido}
                            className="rounded-xl bg-[var(--pq-surface-1)] p-3 flex items-center justify-between gap-2 text-xs"
                          >
                            <div>
                              <span className="pq-num font-bold">#{p.id_pedido}</span> · {cli}{' '}
                              <StatusBadge className="ml-1">{p.estado_entrega}</StatusBadge>
                            </div>
                            <MoneyDisplay usd={p.costo_total} />
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              )}

              {(agendaQuery.data?.insumos_consolidados ?? []).length > 0 && (
                <div className="pq-card rounded-2xl overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--pq-border)] font-display font-bold text-sm">
                    Explosión consolidada de insumos
                  </div>
                  <div className="overflow-x-auto">
                    <table className="pq-num w-full text-xs">
                      <thead className="bg-[var(--pq-surface-1)] text-[var(--pq-on-surface-muted)]">
                        <tr>
                          <th className="px-4 py-2 text-left">Ingrediente</th>
                          <th className="px-4 py-2 text-right">Requerido</th>
                          <th className="px-4 py-2 text-right">Disponible</th>
                          <th className="px-4 py-2 text-right">Estado</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pq-border)]">
                        {(agendaQuery.data?.insumos_consolidados ?? []).map((ins) => {
                          const falt = parseFloat(String(ins.faltante ?? 0));
                          const ok = ins.suficiente !== false && falt <= 0;
                          return (
                            <tr key={ins.id_ingrediente}>
                              <td className="px-4 py-2.5 font-semibold">{ins.nombre_ing}</td>
                              <td className="px-4 py-2.5 text-right">
                                {parseFloat(String(ins.requerido || 0))} {ins.unidad_medida}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                {parseFloat(String(ins.disponible || 0))} {ins.unidad_medida}
                              </td>
                              <td className="px-4 py-2.5 text-right">
                                <StatusBadge tone={ok ? 'ok' : 'err'}>
                                  {ok ? 'Suficiente' : `Falta ${falt} ${ins.unidad_medida || ''}`}
                                </StatusBadge>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* CIERRE DE CAJA */}
      {tab === 'cierre-caja' && esAdminODev && (
        <div className="space-y-4">
          <div className="flex items-center gap-2.5">
            <label htmlFor="rep-cierre-fecha" className="text-xs font-bold text-[var(--pq-on-surface-muted)]">
              Fecha:
            </label>
            <input
              id="rep-cierre-fecha"
              type="date"
              value={cierreFecha}
              onChange={(e) => setCierreFecha(e.target.value)}
              className="pq-num h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] px-3 text-xs"
            />
          </div>

          {cierreQuery.isLoading ? (
            <LoadingCards count={3} />
          ) : cierreQuery.isError ? (
            <ErrorState
              message="No se pudo cargar el cierre de caja."
              onRetry={() => void cierreQuery.refetch()}
            />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Recaudado USD
                  </div>
                  <div className="pq-num font-display font-bold text-xl text-[var(--pq-accent-text)] mt-1">
                    $ {parseFloat(String(cierreQuery.data?.total_usd || 0)).toFixed(2)}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Estimado Bs.
                  </div>
                  <div className="pq-num font-display font-bold text-lg mt-1">
                    {parseFloat(String(cierreQuery.data?.total_bs_estimado || 0)).toLocaleString('es-VE', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    Bs.
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Pagos del día
                  </div>
                  <div className="pq-num font-display font-bold text-xl mt-1">
                    {cierreQuery.data?.cantidad_pagos ?? 0}
                  </div>
                </div>
              </div>

              {(cierreQuery.data?.por_metodo ?? []).length === 0 ? (
                <EmptyState
                  icon={Wallet}
                  title="Sin movimientos"
                  message="No se registraron pagos para esta fecha."
                />
              ) : (
                <div className="pq-card rounded-2xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="pq-num w-full text-xs">
                      <thead className="bg-[var(--pq-surface-1)] text-[var(--pq-on-surface-muted)]">
                        <tr>
                          <th className="px-4 py-2.5 text-left">Método</th>
                          <th className="px-4 py-2.5 text-left">Moneda</th>
                          <th className="px-4 py-2.5 text-center">Cant.</th>
                          <th className="px-4 py-2.5 text-right">Original</th>
                          <th className="px-4 py-2.5 text-right">Equiv. USD</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[var(--pq-border)]">
                        {(cierreQuery.data?.por_metodo ?? []).map((m, idx) => (
                          <tr key={idx}>
                            <td className="px-4 py-2.5 font-semibold">{m.metodo_pago}</td>
                            <td className="px-4 py-2.5">
                              <StatusBadge tone="warn">{m.moneda || 'USD'}</StatusBadge>
                            </td>
                            <td className="px-4 py-2.5 text-center">{m.cantidad}</td>
                            <td className="px-4 py-2.5 text-right">
                              {formatOriginalCurrency(m.total_original, m.moneda || 'USD')}
                            </td>
                            <td className="px-4 py-2.5 text-right font-bold">
                              $ {parseFloat(String(m.total_usd || 0)).toFixed(2)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* MERMAS */}
      {tab === 'mermas' && (
        <div className="space-y-4">
          {mermasQuery.isLoading ? (
            <LoadingCards count={2} />
          ) : mermasQuery.isError ? (
            <ErrorState
              message="No se pudo cargar el reporte de mermas."
              onRetry={() => void mermasQuery.refetch()}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Lotes vencidos
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-1">
                    {mermasQuery.data?.totalLotesVencidos ?? 0}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Cantidad perdida
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-1">
                    {parseFloat(String(mermasQuery.data?.mermaTotal ?? 0))}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Valor en riesgo
                  </div>
                  <div className="font-display font-bold text-lg text-[var(--pq-danger-text)] mt-1">
                    <MoneyDisplay usd={mermasQuery.data?.mermaValorEstimado ?? 0} />
                  </div>
                </div>
              </div>

              {(mermasQuery.data?.lotes ?? []).length === 0 ? (
                <EmptyState
                  icon={CheckCircle2}
                  title="Sin mermas"
                  message="Ningún lote vencido tiene stock disponible."
                />
              ) : (
                <div className="space-y-2">
                  {(mermasQuery.data?.lotes ?? []).map((l) => (
                    <div
                      key={l.id_lote}
                      className="rounded-xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)]/40 p-3 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold">
                          {l.Ingrediente?.nombre_ing || `Ingrediente #${l.id_ingrediente}`}
                        </div>
                        <div className="pq-num text-[var(--pq-on-surface-muted)]">
                          Lote #{l.id_lote} · venció {String(l.fecha_venc || '').slice(0, 10)}
                        </div>
                      </div>
                      <div className="pq-num font-bold">
                        {parseFloat(String(l.cantidad_actual || 0))} {l.Ingrediente?.unidad_medida || ''}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* TRAZABILIDAD */}
      {tab === 'trazabilidad' && (
        <div className="space-y-4">
          {trazQuery.isLoading ? (
            <LoadingCards count={2} />
          ) : trazQuery.isError ? (
            <ErrorState
              message="No se pudo cargar la trazabilidad FEFO."
              onRetry={() => void trazQuery.refetch()}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Consumos FIFO
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-1">
                    {trazQuery.data?.totalRegistros ?? 0}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Total consumido
                  </div>
                  <div className="pq-num font-display font-bold text-2xl mt-1">
                    {parseFloat(String(trazQuery.data?.totalConsumido ?? 0))}
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Violaciones FEFO
                  </div>
                  <div
                    className={`pq-num font-display font-bold text-2xl mt-1 ${
                      trazQuery.data?.violacionesFEFO
                        ? 'text-[var(--pq-danger-text)]'
                        : 'text-[var(--pq-success-text)]'
                    }`}
                  >
                    {trazQuery.data?.violacionesFEFO ?? 0}
                  </div>
                </div>
              </div>

              {(trazQuery.data?.registros ?? []).length === 0 ? (
                <EmptyState
                  icon={ClipboardCheck}
                  title="Sin consumos"
                  message="Los consumos FEFO se registran al pasar un pedido a cocina."
                />
              ) : (
                <div className="space-y-2">
                  {(trazQuery.data?.registros ?? []).map((r, idx) => (
                    <div
                      key={idx}
                      className="pq-card rounded-xl p-3 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-bold flex items-center gap-1.5">
                          <span>{r.ingrediente || 'Ingrediente'}</span>
                          {!r.fefo && (
                            <AlertTriangle
                              className="w-3.5 h-3.5 text-[var(--pq-danger-text)]"
                              aria-hidden="true"
                            />
                          )}
                        </div>
                        <div className="pq-num text-[var(--pq-on-surface-muted)]">
                          Lote #{r.lote?.id_lote ?? '?'} ·{' '}
                          {r.pedido ? `Pedido #${r.pedido.id_pedido}` : 'Ajuste manual'} ·{' '}
                          {String(r.fecha_consumo || '').slice(0, 16).replace('T', ' ')}
                        </div>
                      </div>
                      <div className="pq-num font-bold">{parseFloat(String(r.cantidad_consumida || 0))}</div>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* HISTORIAL ENTREGADOS */}
      {tab === 'historial' && (
        <div className="space-y-3">
          {historialQuery.isLoading ? (
            <LoadingCards count={3} />
          ) : historialQuery.isError ? (
            <ErrorState
              message="No se pudo cargar el historial de pedidos."
              onRetry={() => void historialQuery.refetch()}
            />
          ) : (historialQuery.data ?? []).length === 0 ? (
            <EmptyState
              icon={History}
              title="Sin pedidos entregados"
              message="Aún no hay pedidos marcados como entregados."
            />
          ) : (
            <div className="space-y-2">
              {(historialQuery.data ?? []).map((p) => (
                <div
                  key={p.id_pedido}
                  className="pq-card rounded-xl p-3.5 flex items-center justify-between text-xs"
                >
                  <div>
                    <div className="pq-num font-bold">
                      Pedido #{p.id_pedido} ·{' '}
                      {p.Cliente ? `${p.Cliente.nombre || ''} ${p.Cliente.apellido || ''}`.trim() : 'Cliente'}
                    </div>
                    <div className="pq-num text-[var(--pq-on-surface-muted)]">
                      Entrega {String(p.fecha_entrega || p.createdAt || '').slice(0, 10)} · Pago{' '}
                      {p.estado_pago}
                    </div>
                  </div>
                  <div className="font-bold">
                    <MoneyDisplay usd={p.costo_total} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* BALANCE FINANCIERO */}
      {tab === 'balance' && esAdminODev && (
        <div className="space-y-4">
          {balanceQuery.isLoading ? (
            <LoadingCards count={3} />
          ) : balanceQuery.isError ? (
            <ErrorState
              message="No se pudo cargar el balance financiero."
              onRetry={() => void balanceQuery.refetch()}
            />
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Ventas totales
                  </div>
                  <div className="font-display font-bold text-lg mt-1">
                    <MoneyDisplay usd={balanceQuery.data?.totalVentas ?? 0} />
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Cobrado
                  </div>
                  <div className="font-display font-bold text-lg text-[var(--pq-success-text)] mt-1">
                    <MoneyDisplay usd={balanceQuery.data?.totalAbonado ?? 0} />
                  </div>
                </div>
                <div className="pq-card rounded-2xl p-4">
                  <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                    Pendiente por cobrar
                  </div>
                  <div className="font-display font-bold text-lg text-[var(--pq-danger-text)] mt-1">
                    <MoneyDisplay usd={balanceQuery.data?.balancePendiente ?? 0} />
                  </div>
                </div>
              </div>

              <div className="pq-card rounded-2xl p-5">
                <h3 className="font-display font-bold text-base mb-3">
                  Resumen financiero (USD)
                </h3>
                <div className="h-64 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={balanceChartData} margin={{ top: 10, right: 12, left: -8, bottom: 8 }}>
                      <CartesianGrid
                        strokeDasharray="3 3"
                        stroke={isDark ? 'rgba(255,255,255,0.08)' : 'rgba(130,118,96,0.18)'}
                      />
                      <XAxis
                        dataKey="categoria"
                        tick={{ fill: isDark ? '#c9c2b5' : '#4f4632', fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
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
                        itemStyle={{ color: isDark ? '#ece7de' : '#1b1c1c' }}
                        formatter={(val: number) => [`$ ${val.toFixed(2)}`, 'Monto']}
                      />
                      <Bar dataKey="monto" fill="#785900" radius={[8, 8, 0, 0]} maxBarSize={64} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
