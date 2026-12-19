import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  pagoPedidoSchema,
  pedidoCreateSchema,
  type PagoPedidoInput,
  type PedidoCreateInput,
} from '@panqueo/shared';
import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from '@tanstack/react-query';
import {
  Search,
  Plus,
  User,
  Calendar,
  ArrowRight,
  ClipboardList,
  Check,
  Clock,
  ChefHat,
  PackageCheck,
  Truck,
  XCircle,
  CreditCard,
  Share2,
  FileText,
  Minus,
  X,
} from 'lucide-react';
import { apiFetch, ApiError, fechaLocalYMD } from '../lib/api';
import type { Cliente, PagoPedido, Pedido, Receta } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useToast } from '../context/ToastContext';
import { Drawer } from '../components/ui/Drawer';
import { ExportButtons } from '../components/ui/ExportButtons';
import { FieldError } from '../components/ui/FieldError';
import { Modal } from '../components/ui/Modal';
import { formatOriginalCurrency, MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge, type BadgeTone } from '../components/ui/StateViews';
import {
  exportPedidoReceiptPdf,
  formatDualAmount,
  type ExportTablePayload,
} from '../lib/export';

type OrderFilter = 'all' | 'pending' | 'production' | 'done';

interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

interface PedidosPageData {
  pedidos: Pedido[];
  pagination: PaginationMeta;
}

const STEPPER_STATES = [
  { key: 'Por Preparar', icon: Clock },
  { key: 'En Cocina', icon: ChefHat },
  { key: 'Listo', icon: PackageCheck },
  { key: 'Entregado', icon: Truck },
] as const;

interface StockShortage {
  ingrediente: string;
  receta: string;
  disponible: number;
  requerido: number;
}

export function OrdersPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { esAdminODev, hasRole, puedeCobrarPedido } = useAuth();
  const { fmtBs, tasaTrabajo, monedaTrabajo } = useCurrency();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<OrderFilter>('all');
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [exportingReceipt, setExportingReceipt] = useState(false);

  // Cancel panel inside Drawer
  const [cancelPanelOpen, setCancelPanelOpen] = useState(false);
  const [cancelMotivo, setCancelMotivo] = useState('');
  const [cancelReintegrar, setCancelReintegrar] = useState(true);

  // New Order Modal
  const [newOrderOpen, setNewOrderOpen] = useState(false);
  const [newLines, setNewLines] = useState<Record<number, number>>({});
  const [stockShortages, setStockShortages] = useState<StockShortage[]>([]);

  const payForm = useForm<PagoPedidoInput>({
    resolver: zodResolver(pagoPedidoSchema) as Resolver<PagoPedidoInput>,
    defaultValues: {
      monto: '' as unknown as number,
      moneda: 'USD',
      metodo_pago: 'Pago Movil',
      referencia: '',
      observaciones: '',
    },
  });

  const orderForm = useForm<PedidoCreateInput>({
    resolver: zodResolver(pedidoCreateSchema) as Resolver<PedidoCreateInput>,
    defaultValues: {
      id_cliente: 0,
      fecha_entrega: fechaLocalYMD(new Date(Date.now() + 86_400_000)),
      estado_pago: 'Pendiente',
      monto_abonado: '' as unknown as number,
      detalles: [],
    },
  });

  const watchedPayState = orderForm.watch('estado_pago');

  useEffect(() => {
    const rawPedido = searchParams.get('pedido');
    if (!rawPedido) return;
    const parsedId = Number(rawPedido);
    if (Number.isInteger(parsedId) && parsedId > 0) {
      setCancelPanelOpen(false);
      setSelectedOrderId(parsedId);
    }
    const next = new URLSearchParams(searchParams);
    next.delete('pedido');
    setSearchParams(next, { replace: true });
  }, [searchParams, setSearchParams]);

  const pedidosQuery = useInfiniteQuery<
    PedidosPageData,
    Error,
    InfiniteData<PedidosPageData, number>,
    readonly ['pedidos', 'list', { fechaDesde: string; fechaHasta: string }],
    number
  >({
    queryKey: ['pedidos', 'list', { fechaDesde, fechaHasta }],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        page: String(pageParam),
        limit: '20',
      });
      if (fechaDesde) params.set('fecha_desde', fechaDesde);
      if (fechaHasta) params.set('fecha_hasta', fechaHasta);
      const res = await apiFetch<{
        pedidos?: Pedido[];
        total?: number;
        pagination?: PaginationMeta;
      }>(`/pedidos?${params.toString()}`);
      const pedidos = res.data?.pedidos ?? [];
      const total = res.data?.pagination?.total ?? res.data?.total ?? pedidos.length;
      const limit = res.data?.pagination?.limit ?? 20;
      const page = res.data?.pagination?.page ?? pageParam;
      const totalPages = res.data?.pagination?.totalPages ?? Math.max(1, Math.ceil(total / limit));
      const hasMore = res.data?.pagination?.hasMore ?? page < totalPages;
      return {
        pedidos,
        pagination: { page, limit, total, totalPages, hasMore },
      };
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore ? lastPage.pagination.page + 1 : undefined,
  });

  const orderDetailQuery = useQuery({
    queryKey: ['pedido-detalle', selectedOrderId],
    enabled: selectedOrderId !== null,
    queryFn: async () => {
      const [orderRes, pagosRes] = await Promise.all([
        apiFetch<Pedido>(`/pedidos/${selectedOrderId}`),
        apiFetch<{
          pagos?: PagoPedido[];
          total_abonado_usd?: number;
          saldo_pendiente_usd?: number;
        }>(`/pedidos/${selectedOrderId}/pagos`).catch(() => null),
      ]);
      return {
        pedido: orderRes.data,
        pagos: pagosRes?.data?.pagos ?? [],
        totalAbonado: pagosRes?.data?.total_abonado_usd,
        saldoPendiente: pagosRes?.data?.saldo_pendiente_usd,
      };
    },
  });

  const clientesQuery = useQuery({
    queryKey: ['clientes', 'for-order'],
    enabled: newOrderOpen,
    queryFn: async () => {
      const res = await apiFetch<{ clientes?: Cliente[] } | Cliente[]>('/clientes?limit=100');
      if (Array.isArray(res.data)) return res.data;
      return res.data?.clientes ?? [];
    },
  });

  const recetasQuery = useQuery({
    queryKey: ['recetas', 'for-order'],
    enabled: newOrderOpen,
    queryFn: async () => {
      const res = await apiFetch<{ recetas?: Receta[]; items?: Receta[] } | Receta[]>(
        '/recetas?limit=50',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.recetas ?? res.data?.items ?? [];
    },
  });

  const invalidateOrders = () => {
    void queryClient.invalidateQueries({ queryKey: ['pedidos'] });
    void queryClient.invalidateQueries({ queryKey: ['pedido-detalle', selectedOrderId] });
    void queryClient.invalidateQueries({ queryKey: ['alertas'] });
    void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
  };

  const patchEstadoMutation = useMutation({
    mutationFn: async ({
      id,
      payload,
    }: {
      id: number;
      payload: Record<string, unknown>;
    }) => {
      return apiFetch(`/pedidos/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
    },
    onMutate: async ({ id, payload }) => {
      await queryClient.cancelQueries({ queryKey: ['pedidos'] });
      await queryClient.cancelQueries({ queryKey: ['pedido-detalle', id] });

      const previousLists = queryClient.getQueriesData<InfiniteData<PedidosPageData>>({
        queryKey: ['pedidos'],
      });
      const previousDetail = queryClient.getQueryData<{
        pedido: Pedido;
        pagos: PagoPedido[];
        totalAbonado?: number;
        saldoPendiente?: number;
      }>(['pedido-detalle', id]);

      const patchOrder = (order: Pedido): Pedido => ({
        ...order,
        ...(typeof payload.estado_entrega === 'string'
          ? { estado_entrega: payload.estado_entrega }
          : {}),
        ...(typeof payload.estado_pago === 'string'
          ? { estado_pago: payload.estado_pago }
          : {}),
        ...(payload.monto_abonado !== undefined
          ? { monto_abonado: payload.monto_abonado as number | string }
          : {}),
      });

      queryClient.setQueriesData<InfiniteData<PedidosPageData>>(
        { queryKey: ['pedidos'] },
        (old) => {
          if (!old || !Array.isArray(old.pages)) return old;
          return {
            ...old,
            pages: old.pages.map((page) => ({
              ...page,
              pedidos: page.pedidos.map((o) => (o.id_pedido === id ? patchOrder(o) : o)),
            })),
          };
        },
      );

      if (previousDetail?.pedido) {
        queryClient.setQueryData(['pedido-detalle', id], {
          ...previousDetail,
          pedido: patchOrder(previousDetail.pedido),
        });
      }

      return { previousLists, previousDetail, id };
    },
    onSuccess: () => {
      showToast('Pedido actualizado correctamente', 'success');
    },
    onError: (err, _vars, context) => {
      if (context) {
        for (const [key, data] of context.previousLists) {
          queryClient.setQueryData(key, data);
        }
        if (context.previousDetail !== undefined) {
          queryClient.setQueryData(['pedido-detalle', context.id], context.previousDetail);
        }
      }
      showToast(err instanceof ApiError ? err.message : 'Error al actualizar pedido', 'error');
    },
    onSettled: () => {
      invalidateOrders();
    },
  });

  const addPagoMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: PagoPedidoInput }) => {
      return apiFetch(`/pedidos/${id}/pagos`, {
        method: 'POST',
        body: JSON.stringify({
          monto: data.monto,
          moneda: data.moneda,
          metodo_pago: data.metodo_pago,
          referencia: data.referencia?.trim() || undefined,
          observaciones: data.observaciones?.trim() || undefined,
        }),
      });
    },
    onSuccess: () => {
      showToast('Abono registrado correctamente', 'success');
      payForm.reset({
        monto: '' as unknown as number,
        moneda: 'USD',
        metodo_pago: 'Pago Movil',
        referencia: '',
        observaciones: '',
      });
      invalidateOrders();
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo registrar el abono', 'error');
    },
  });

  const cancelOrderMutation = useMutation({
    mutationFn: async ({ id, reintegrar }: { id: number; reintegrar: boolean }) => {
      return apiFetch<{ reintegrado?: boolean; lotes_afectados?: number }>(
        `/pedidos/${id}/cancelar`,
        {
          method: 'POST',
          body: JSON.stringify({
            reintegrar_inventario: reintegrar,
            motivo: cancelMotivo.trim() || 'Cancelado desde web-app',
          }),
        },
      );
    },
    onSuccess: (res, vars) => {
      const d = res.data ?? {};
      const msg = d.reintegrado
        ? `Pedido #${vars.id} cancelado · Insumos reintegrados (${d.lotes_afectados ?? 0} lotes)`
        : `Pedido #${vars.id} cancelado`;
      showToast(msg, 'success');
      setCancelPanelOpen(false);
      setCancelMotivo('');
      invalidateOrders();
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo cancelar el pedido', 'error');
    },
  });

  const createOrderMutation = useMutation({
    mutationFn: async (data: PedidoCreateInput) => {
      const detalles = data.detalles;

      const valRes = await apiFetch<{
        suficiente?: boolean;
        faltantes?: Array<{
          ingrediente?: string;
          nombre_ing?: string;
          recetas?: string[];
          receta?: string;
          disponible?: number | string;
          requerido?: number | string;
          cantidad_requerida?: number | string;
        }>;
      }>('/pedidos/validar-stock', {
        method: 'POST',
        body: JSON.stringify({ detalles, items: detalles }),
      });

      const faltantes = valRes.data?.faltantes ?? [];
      if (valRes.data?.suficiente === false || faltantes.length > 0) {
        const mapped: StockShortage[] = faltantes.map((x) => ({
          ingrediente: x.ingrediente || x.nombre_ing || 'Ingrediente',
          receta: Array.isArray(x.recetas) ? x.recetas.join(', ') : x.receta || 'pedido',
          disponible: parseFloat(String(x.disponible ?? 0)),
          requerido: parseFloat(String(x.requerido ?? x.cantidad_requerida ?? 0)),
        }));
        setStockShortages(mapped);
        throw new Error('STOCK_INSUFICIENTE');
      }

      const total = detalles.reduce((s, d) => s + d.cantidad * (d.precio_unitario ?? 0), 0);
      const montoAbonado =
        data.estado_pago === 'Pagado'
          ? total
          : data.estado_pago === 'Abonado'
            ? data.monto_abonado ?? 0
            : 0;

      return apiFetch<Pedido>('/pedidos', {
        method: 'POST',
        body: JSON.stringify({
          id_cliente: data.id_cliente,
          fecha_entrega: data.fecha_entrega,
          estado_pago: data.estado_pago,
          monto_abonado: montoAbonado,
          detalles,
        }),
      });
    },
    onSuccess: (res) => {
      showToast(`Pedido #${res.data?.id_pedido ?? ''} registrado`, 'success');
      setNewOrderOpen(false);
      setNewLines({});
      orderForm.reset({
        id_cliente: 0,
        fecha_entrega: fechaLocalYMD(new Date(Date.now() + 86_400_000)),
        estado_pago: 'Pendiente',
        monto_abonado: '' as unknown as number,
        detalles: [],
      });
      setStockShortages([]);
      invalidateOrders();
    },
    onError: (err) => {
      if (err instanceof Error && err.message === 'STOCK_INSUFICIENTE') {
        showToast('Stock insuficiente para producir el pedido', 'error');
        return;
      }
      showToast(err instanceof ApiError ? err.message : 'No se pudo crear el pedido', 'error');
    },
  });

  const loadedOrders = useMemo(
    () => pedidosQuery.data?.pages.flatMap((page) => page.pedidos) ?? [],
    [pedidosQuery.data],
  );

  const totalOrders = pedidosQuery.data?.pages[0]?.pagination.total ?? loadedOrders.length;

  const filteredOrders = useMemo(() => {
    let list = loadedOrders.filter((o) => o.estado_entrega !== 'Entregado');
    if (filter === 'pending') list = list.filter((o) => o.estado_entrega === 'Por Preparar');
    if (filter === 'production') list = list.filter((o) => o.estado_entrega === 'En Cocina');
    if (filter === 'done') list = list.filter((o) => o.estado_entrega === 'Listo');

    const q = search.trim().toLowerCase();
    if (q) {
      list = list.filter((o) => {
        const cName = o.Cliente
          ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.toLowerCase()
          : '';
        return (
          String(o.id_pedido).includes(q) ||
          cName.includes(q) ||
          String(o.fecha_entrega || '').toLowerCase().includes(q)
        );
      });
    }
    return list;
  }, [loadedOrders, filter, search]);

  const canAdvanceState = (actual: string, next: string): boolean => {
    if (esAdminODev) return true;
    if (hasRole('cocinero')) {
      return (
        (actual === 'Por Preparar' && next === 'En Cocina') ||
        (actual === 'En Cocina' && next === 'Listo')
      );
    }
    if (hasRole('vendedor')) {
      return actual === 'Listo' && next === 'Entregado';
    }
    return false;
  };

  const newOrderTotal = useMemo(() => {
    const recetas = recetasQuery.data ?? [];
    return Object.entries(newLines).reduce((sum, [rid, qty]) => {
      const r = recetas.find((item) => item.id_receta === Number(rid));
      const price = r?.precio_sugerido != null ? parseFloat(String(r.precio_sugerido)) : 0;
      return sum + qty * price;
    }, 0);
  }, [newLines, recetasQuery.data]);

  const syncOrderDetalles = (lines: Record<number, number>) => {
    const recetas = recetasQuery.data ?? [];
    const detalles = Object.entries(lines)
      .filter(([, qty]) => qty > 0)
      .map(([rid, qty]) => {
        const rec = recetas.find((r) => r.id_receta === Number(rid));
        return {
          id_receta: Number(rid),
          cantidad: qty,
          precio_unitario: rec?.precio_sugerido != null ? parseFloat(String(rec.precio_sugerido)) : 0,
        };
      });
    orderForm.setValue('detalles', detalles, { shouldValidate: orderForm.formState.isSubmitted });
  };

  const handleNewOrderSubmit = orderForm.handleSubmit((data) => {
    setStockShortages([]);
    if (data.estado_pago === 'Abonado') {
      const ab = data.monto_abonado ?? 0;
      if (!Number.isFinite(ab) || ab <= 0) {
        orderForm.setError('monto_abonado', { message: 'Ingresa un abono válido' });
        return;
      }
      if (newOrderTotal > 0 && ab > newOrderTotal) {
        orderForm.setError('monto_abonado', {
          message: 'El abono no puede superar el total del pedido',
        });
        return;
      }
    }
    createOrderMutation.mutate(data);
  });

  const sendWhatsAppReceipt = (o: Pedido, totalAbonado: number, saldoPendiente: number) => {
    const cName = o.Cliente
      ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim()
      : 'Cliente general';
    const detalles = o.DetallePedidos ?? o.detalle ?? [];
    const fmtLine = (usd: number) =>
      tasaTrabajo ? `$${usd.toFixed(2)} (${fmtBs(usd)})` : `$${usd.toFixed(2)}`;
    const linesText = detalles
      .map(
        (d) =>
          `• ${parseFloat(String(d.cantidad || 0))}× ${d.Receta?.nombre_receta || `Receta #${d.id_receta}`} — $${(parseFloat(String(d.cantidad || 0)) * parseFloat(String(d.precio_unitario || 0))).toFixed(2)}`,
      )
      .join('\n');
    const text = [
      `*PanQueo · Recibo Pedido #${o.id_pedido}*`,
      `Cliente: ${cName}`,
      `Entrega: ${o.fecha_entrega ? String(o.fecha_entrega).slice(0, 10) : 'Por definir'} · Estado: ${o.estado_entrega}`,
      '',
      '*Productos:*',
      linesText || '• Sin detalle',
      '',
      `Total: ${fmtLine(parseFloat(String(o.costo_total || 0)))}`,
      `Abonado: ${fmtLine(totalAbonado)}`,
      `Saldo pendiente: ${fmtLine(saldoPendiente)}`,
    ].join('\n');

    const rawPhone = String(o.Cliente?.telefono || '').replace(/\D/g, '');
    const phone =
      rawPhone.length === 11 && rawPhone.startsWith('0') ? `58${rawPhone.slice(1)}` : rawPhone;
    if (phone.length >= 7) {
      window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener,noreferrer');
    } else if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text);
      showToast('Recibo copiado al portapapeles', 'success');
    }
  };

  const handleExportReceiptPdf = async (o: Pedido, pagos: PagoPedido[]) => {
    setExportingReceipt(true);
    try {
      await exportPedidoReceiptPdf(o, pagos, tasaTrabajo);
      showToast(`Recibo PDF del pedido #${o.id_pedido} generado`, 'success');
    } catch {
      showToast('No se pudo generar el recibo PDF', 'error');
    } finally {
      setExportingReceipt(false);
    }
  };

  const detail = orderDetailQuery.data?.pedido;
  const detailPagos = orderDetailQuery.data?.pagos ?? [];
  const detailTotal = parseFloat(String(detail?.costo_total || 0));
  const detailAbonado =
    orderDetailQuery.data?.totalAbonado != null
      ? parseFloat(String(orderDetailQuery.data.totalAbonado))
      : parseFloat(String(detail?.monto_abonado || 0));
  const detailSaldo =
    orderDetailQuery.data?.saldoPendiente != null
      ? parseFloat(String(orderDetailQuery.data.saldoPendiente))
      : Math.max(0, detailTotal - detailAbonado);
  const payPct =
    detailTotal > 0
      ? Math.min(100, Math.max(0, Math.round((detailAbonado / detailTotal) * 100)))
      : detail?.estado_pago === 'Pagado'
        ? 100
        : 0;

  const statusTone = (est: string): BadgeTone => {
    if (est === 'Listo' || est === 'Entregado') return 'ok';
    if (est === 'En Cocina') return 'info';
    if (est === 'Cancelado') return 'err';
    return 'warn';
  };

  const payTone = (est: string): BadgeTone => {
    if (est === 'Pagado') return 'ok';
    if (est === 'Abonado') return 'info';
    return 'warn';
  };

  const buildOrdersExportPayload = (): ExportTablePayload => ({
    title: 'Listado de Pedidos',
    subtitle: `Filtro: ${filter} · ${filteredOrders.length} pedido(s)`,
    filename: `panqueo-pedidos-${fechaLocalYMD()}`,
    tasaBcv: tasaTrabajo,
    monedaBase: monedaTrabajo,
    columns: [
      { header: 'Pedido', key: 'id', align: 'left' },
      { header: 'Cliente', key: 'cliente', align: 'left' },
      { header: 'Entrega', key: 'entrega', align: 'left' },
      { header: 'Estado', key: 'estado', align: 'left' },
      { header: 'Pago', key: 'pago', align: 'left' },
      { header: 'Total USD', key: 'totalUsd', align: 'right' },
      { header: 'Total Bs.', key: 'totalBs', align: 'right' },
    ],
    rows: filteredOrders.map((o) => {
      const cli = o.Cliente ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim() : 'Cliente';
      const { usdText, bsText } = formatDualAmount(o.costo_total, tasaTrabajo);
      return {
        id: `#${o.id_pedido}`,
        cliente: cli,
        entrega: o.fecha_entrega ? String(o.fecha_entrega).slice(0, 10) : 'Por definir',
        estado: o.estado_entrega || '',
        pago: o.estado_pago || '',
        totalUsd: usdText,
        totalBs: bsText,
      };
    }),
  });

  return (
    <div className="space-y-4 pq-enter">
      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar pedido #ID, cliente o fecha..."
              aria-label="Buscar pedidos"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] pl-10 pr-3.5 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros de pedidos">
            {(
              [
                { id: 'all', label: 'Todos' },
                { id: 'pending', label: 'Por Preparar' },
                { id: 'production', label: 'En Cocina' },
                { id: 'done', label: 'Listo' },
              ] as { id: OrderFilter; label: string }[]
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
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <ExportButtons buildPayload={buildOrdersExportPayload} disabled={filteredOrders.length === 0} />
          <button
            type="button"
            onClick={() => {
              setStockShortages([]);
              setNewOrderOpen(true);
            }}
            className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 transition shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Nuevo Pedido
          </button>
        </div>
      </div>

      {/* Date Range Filters */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="flex items-center gap-2">
          <label
            htmlFor="orders-fecha-desde"
            className="text-xs font-bold text-[var(--pq-on-surface-muted)]"
          >
            Desde
          </label>
          <input
            id="orders-fecha-desde"
            type="date"
            value={fechaDesde}
            onChange={(e) => setFechaDesde(e.target.value)}
            className="pq-num h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] px-3 text-xs"
          />
        </div>
        <div className="flex items-center gap-2">
          <label
            htmlFor="orders-fecha-hasta"
            className="text-xs font-bold text-[var(--pq-on-surface-muted)]"
          >
            Hasta
          </label>
          <input
            id="orders-fecha-hasta"
            type="date"
            value={fechaHasta}
            onChange={(e) => setFechaHasta(e.target.value)}
            className="pq-num h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] px-3 text-xs"
          />
        </div>
        {(fechaDesde || fechaHasta) && (
          <button
            type="button"
            onClick={() => {
              setFechaDesde('');
              setFechaHasta('');
            }}
            className="h-9 px-3 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)] inline-flex items-center gap-1 transition"
          >
            <X className="w-3.5 h-3.5" aria-hidden="true" />
            Limpiar fechas
          </button>
        )}
        {!pedidosQuery.isLoading && !pedidosQuery.isError && (
          <span className="pq-num text-xs text-[var(--pq-on-surface-muted)] sm:ml-auto">
            Mostrando {loadedOrders.length} de {totalOrders}
          </span>
        )}
      </div>

      {/* Cards Grid */}
      {pedidosQuery.isLoading ? (
        <LoadingCards count={6} />
      ) : pedidosQuery.isError ? (
        <ErrorState
          message="Error al obtener órdenes desde el backend."
          onRetry={() => void pedidosQuery.refetch()}
        />
      ) : filteredOrders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="Sin pedidos pendientes"
          message="No hay órdenes pendientes con ese criterio."
          actionLabel="Nuevo Pedido"
          onAction={() => setNewOrderOpen(true)}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredOrders.map((o) => {
            const cName = o.Cliente
              ? `${o.Cliente.nombre || ''} ${o.Cliente.apellido || ''}`.trim()
              : 'Sin cliente';
            const fecha = o.fecha_pedido
              ? new Date(o.fecha_pedido).toLocaleDateString('es-VE')
              : '—';
            return (
              <div
                key={o.id_pedido}
                className="pq-card pq-card-interactive rounded-2xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="pq-num font-display font-bold text-base text-[var(--pq-accent-text)]">
                      #{o.id_pedido}
                    </span>
                    <StatusBadge tone={statusTone(o.estado_entrega)}>
                      {o.estado_entrega}
                    </StatusBadge>
                  </div>
                  <div className="font-display font-bold text-sm text-right">
                    <MoneyDisplay usd={o.costo_total} />
                  </div>
                </div>

                <div className="space-y-1.5 text-xs text-[var(--pq-on-surface-muted)]">
                  <div className="flex items-center gap-1.5 font-semibold text-[var(--pq-on-surface)]">
                    <User className="w-3.5 h-3.5 text-[var(--pq-accent-text)] shrink-0" aria-hidden="true" />
                    <span className="truncate">{cName}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="pq-num inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      {fecha}
                    </span>
                    <StatusBadge tone={payTone(o.estado_pago)}>{o.estado_pago}</StatusBadge>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setCancelPanelOpen(false);
                    setSelectedOrderId(o.id_pedido);
                  }}
                  className="mt-auto w-full h-9 rounded-xl bg-[var(--pq-surface-1)] hover:bg-[#ffc107] hover:text-[#261a00] text-xs font-bold flex items-center justify-center gap-1.5 transition"
                >
                  Ver Detalle y Pagos
                  <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {/* Paginación infinita */}
      {!pedidosQuery.isLoading && !pedidosQuery.isError && loadedOrders.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-2">
          <span className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
            Mostrando {loadedOrders.length} de {totalOrders}
          </span>
          {pedidosQuery.hasNextPage && (
            <button
              type="button"
              disabled={pedidosQuery.isFetchingNextPage}
              onClick={() => void pedidosQuery.fetchNextPage()}
              className="h-10 px-5 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] hover:border-[#ffc107] hover:text-[var(--pq-accent-text)] text-xs font-bold transition disabled:opacity-60"
            >
              {pedidosQuery.isFetchingNextPage ? 'Cargando...' : 'Cargar más pedidos'}
            </button>
          )}
        </div>
      )}

      {/* Slide-Over Drawer Detalle de Pedido */}
      <Drawer
        open={selectedOrderId !== null}
        onClose={() => {
          setSelectedOrderId(null);
          setCancelPanelOpen(false);
        }}
        title={detail ? `Pedido #${detail.id_pedido}` : 'Detalle de Pedido'}
        subtitle={
          detail
            ? `Creado: ${detail.createdAt ? new Date(detail.createdAt).toLocaleDateString('es-VE') : '—'} · Entrega: ${detail.fecha_entrega ? String(detail.fecha_entrega).slice(0, 10) : '—'}`
            : undefined
        }
      >
        {orderDetailQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : orderDetailQuery.isError ? (
          <ErrorState
            message="Error al cargar el detalle del pedido."
            onRetry={() => void orderDetailQuery.refetch()}
          />
        ) : detail ? (
          <div className="space-y-5">
            {/* Stepper 4 pasos o banner Cancelado */}
            {detail.estado_entrega === 'Cancelado' ? (
              <div className="rounded-2xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)]/50 p-4 flex items-start gap-3">
                <XCircle className="w-5 h-5 text-[var(--pq-danger-text)] shrink-0 mt-0.5" aria-hidden="true" />
                <div>
                  <div className="font-display font-bold text-sm text-[var(--pq-on-error-container)]">
                    Pedido Cancelado
                  </div>
                  <p className="text-xs text-[var(--pq-on-surface-muted)] mt-0.5">
                    Este pedido fue cancelado y no continúa en el flujo de cocina.
                  </p>
                </div>
              </div>
            ) : (
              <ol className="grid grid-cols-4 gap-1.5" aria-label="Progreso del pedido">
                {STEPPER_STATES.map((step, i) => {
                  const currentIdx = STEPPER_STATES.findIndex((s) => s.key === detail.estado_entrega);
                  const isDone =
                    currentIdx >= 0 &&
                    (i < currentIdx || (currentIdx === STEPPER_STATES.length - 1 && i === currentIdx));
                  const isActive = currentIdx === i;
                  const Icon = isDone ? Check : step.icon;
                  return (
                    <li
                      key={step.key}
                      className={`rounded-xl p-2 text-center border flex flex-col items-center gap-1 ${
                        isActive
                          ? 'border-[#ffc107] bg-[var(--pq-warn-bg)] text-[var(--pq-on-surface)]'
                          : isDone
                            ? 'border-emerald-600/30 bg-[var(--pq-success-bg)] text-[var(--pq-success-text)]'
                            : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-[var(--pq-on-surface-muted)]'
                      }`}
                    >
                      <Icon className="w-4 h-4" aria-hidden="true" />
                      <span className="text-[10px] font-bold leading-tight">{step.key}</span>
                    </li>
                  );
                })}
              </ol>
            )}

            {/* Resumen Cliente y Estado Pago */}
            <div className="rounded-2xl bg-[var(--pq-surface-1)] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <div className="font-bold uppercase text-[var(--pq-on-surface-muted)]">Cliente</div>
                <div className="font-semibold text-sm text-[var(--pq-on-surface)] mt-0.5">
                  {detail.Cliente
                    ? `${detail.Cliente.nombre || ''} ${detail.Cliente.apellido || ''}`.trim()
                    : 'Cliente general'}
                </div>
                <div className="pq-num text-[var(--pq-on-surface-muted)]">
                  {detail.Cliente?.cedula || ''}
                  {detail.Cliente?.telefono ? ` · ${detail.Cliente.telefono}` : ''}
                </div>
              </div>
              <div>
                <div className="font-bold uppercase text-[var(--pq-on-surface-muted)]">
                  Estado de pago
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <StatusBadge tone={payTone(detail.estado_pago)}>
                    {detail.estado_pago}
                  </StatusBadge>
                  <span className="pq-num font-bold text-[var(--pq-on-surface)]">
                    <MoneyDisplay usd={detailTotal} inline />
                  </span>
                </div>
              </div>
            </div>

            {/* Recetas del Pedido */}
            <div className="rounded-2xl border border-[var(--pq-border)] overflow-hidden">
              <div className="px-4 py-2.5 bg-[var(--pq-surface-1)] font-display font-bold text-xs uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                Recetas del Pedido
              </div>
              <div className="overflow-x-auto">
                <table className="pq-num w-full text-xs">
                <thead className="border-b border-[var(--pq-border)] text-[var(--pq-on-surface-muted)]">
                  <tr>
                    <th className="px-4 py-2 text-left">Receta</th>
                    <th className="px-2 py-2 text-center">Cant.</th>
                    <th className="px-4 py-2 text-right">Subtotal</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--pq-border)]">
                  {(detail.DetallePedidos ?? detail.detalle ?? []).map((d, idx) => {
                    const cant = parseFloat(String(d.cantidad || 0));
                    const sub = cant * parseFloat(String(d.precio_unitario || 0));
                    return (
                      <tr key={d.id_detalle ?? idx}>
                        <td className="px-4 py-2.5 font-semibold">
                          {d.Receta?.nombre_receta || `Receta #${d.id_receta}`}
                        </td>
                        <td className="px-2 py-2.5 text-center">{cant}</td>
                        <td className="px-4 py-2.5 text-right font-bold">
                          <MoneyDisplay usd={sub} />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                </table>
              </div>
            </div>

            {/* Barra de pago + Lista de abonos + Formulario multimoneda */}
            <div className="rounded-2xl border border-[var(--pq-border)] p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display font-bold text-sm">Abonos y Pagos</h3>
                <div className="text-right text-xs">
                  <span className="text-[var(--pq-on-surface-muted)] block">Saldo pendiente</span>
                  <span
                    className={`font-bold ${
                      detailSaldo > 0.005
                        ? 'text-[var(--pq-danger-text)]'
                        : 'text-[var(--pq-success-text)]'
                    }`}
                  >
                    <MoneyDisplay usd={detailSaldo} inline />
                  </span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="text-[var(--pq-on-surface-muted)]">
                    Abonado: <MoneyDisplay usd={detailAbonado} inline />
                  </span>
                  <span className="pq-num font-bold">{payPct}%</span>
                </div>
                <div
                  className="h-2.5 w-full rounded-full bg-[var(--pq-surface-2)] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={payPct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                >
                  <div
                    className={`h-full rounded-full ${
                      payPct >= 100 ? 'bg-emerald-600' : 'bg-[#ffc107]'
                    }`}
                    style={{ width: `${payPct}%` }}
                  />
                </div>
              </div>

              {detailPagos.length === 0 ? (
                <p className="text-xs text-[var(--pq-on-surface-muted)]">Sin abonos registrados aún.</p>
              ) : (
                <div className="space-y-2">
                  {detailPagos.map((p, idx) => (
                    <div
                      key={p.id_pago ?? idx}
                      className="rounded-xl bg-[var(--pq-surface-1)] p-2.5 flex items-start justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold flex items-center gap-1.5">
                          <span>{p.metodo_pago || 'Pago'}</span>
                          <StatusBadge tone="warn">{p.moneda || 'USD'}</StatusBadge>
                        </div>
                        <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)] mt-0.5">
                          {p.fecha_pago ? String(p.fecha_pago).slice(0, 16).replace('T', ' ') : '—'}
                          {p.referencia ? ` · Ref. ${p.referencia}` : ''}
                        </div>
                      </div>
                      <div className="pq-num text-right font-bold whitespace-nowrap">
                        <div>{formatOriginalCurrency(p.monto_original ?? p.monto_usd, p.moneda || 'USD')}</div>
                        {p.moneda && p.moneda !== 'USD' && (
                          <div className="text-[10px] text-[var(--pq-on-surface-muted)]">
                            $ {parseFloat(String(p.monto_usd || 0)).toFixed(2)}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {detail.estado_pago !== 'Pagado' &&
                detail.estado_entrega !== 'Cancelado' &&
                puedeCobrarPedido && (
                  <form
                    onSubmit={payForm.handleSubmit((data) => {
                      addPagoMutation.mutate({ id: detail.id_pedido, data });
                    })}
                    noValidate
                    className="pt-3 border-t border-[var(--pq-border)] space-y-2.5"
                  >
                    <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
                      Registrar Abono Multimoneda
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      <div>
                        <input
                          type="number"
                          min="0.01"
                          step="0.01"
                          placeholder={detailSaldo > 0 ? detailSaldo.toFixed(2) : '0.00'}
                          aria-label="Monto del abono"
                          aria-invalid={Boolean(payForm.formState.errors.monto)}
                          aria-describedby={payForm.formState.errors.monto ? 'pay-monto-err' : undefined}
                          {...payForm.register('monto')}
                          className="pq-num w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
                        />
                        <FieldError id="pay-monto-err" message={payForm.formState.errors.monto?.message} />
                      </div>
                      <select
                        aria-label="Moneda del pago"
                        {...payForm.register('moneda')}
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-xs"
                      >
                        <option value="USD">USD ($)</option>
                        <option value="Bs">Bs. (VES)</option>
                        <option value="EUR">EUR (€)</option>
                      </select>
                      <div>
                        <select
                          aria-label="Método de pago"
                          aria-invalid={Boolean(payForm.formState.errors.metodo_pago)}
                          aria-describedby={payForm.formState.errors.metodo_pago ? 'pay-metodo-err' : undefined}
                          {...payForm.register('metodo_pago')}
                          className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-xs"
                        >
                          <option value="Pago Movil">Pago Móvil</option>
                          <option value="Zelle">Zelle</option>
                          <option value="Efectivo USD">Efectivo USD</option>
                          <option value="Efectivo Bs">Efectivo Bs</option>
                          <option value="Punto de Venta">Punto de Venta</option>
                          <option value="Transferencia">Transferencia</option>
                        </select>
                        <FieldError id="pay-metodo-err" message={payForm.formState.errors.metodo_pago?.message} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        maxLength={60}
                        {...payForm.register('referencia')}
                        placeholder="Referencia (opcional)"
                        aria-label="Referencia del pago"
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        maxLength={140}
                        {...payForm.register('observaciones')}
                        placeholder="Observaciones (opcional)"
                        aria-label="Observaciones del pago"
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={addPagoMutation.isPending}
                      className="h-9 px-4 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-95 disabled:opacity-60"
                    >
                      <CreditCard className="w-3.5 h-3.5" aria-hidden="true" />
                      {addPagoMutation.isPending ? 'Registrando...' : 'Registrar Abono'}
                    </button>
                  </form>
                )}
            </div>

            {/* Acciones de estado, WhatsApp y Cancelar */}
            <div className="flex flex-wrap gap-2">
              {(() => {
                const idx = STEPPER_STATES.findIndex((s) => s.key === detail.estado_entrega);
                const next =
                  detail.estado_entrega !== 'Cancelado' && idx >= 0 && idx < STEPPER_STATES.length - 1
                    ? STEPPER_STATES[idx + 1].key
                    : null;
                if (!next || !canAdvanceState(detail.estado_entrega, next)) return null;
                return (
                  <button
                    type="button"
                    disabled={patchEstadoMutation.isPending}
                    onClick={() =>
                      patchEstadoMutation.mutate({
                        id: detail.id_pedido,
                        payload: { estado_entrega: next },
                      })
                    }
                    className="h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-95"
                  >
                    Pasar a {next}
                  </button>
                );
              })()}

              {detail.estado_pago !== 'Pagado' &&
                detail.estado_entrega !== 'Cancelado' &&
                puedeCobrarPedido && (
                  <button
                    type="button"
                    disabled={patchEstadoMutation.isPending}
                    onClick={() =>
                      patchEstadoMutation.mutate({
                        id: detail.id_pedido,
                        payload: { estado_pago: 'Pagado', monto_abonado: detailTotal },
                      })
                    }
                    className="h-10 px-4 rounded-xl bg-emerald-700 text-white font-bold text-xs hover:brightness-110"
                  >
                    Marcar Pagado
                  </button>
                )}

              <button
                type="button"
                onClick={() => sendWhatsAppReceipt(detail, detailAbonado, detailSaldo)}
                className="h-10 px-4 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] font-bold text-xs inline-flex items-center gap-1.5 hover:border-[var(--pq-border-strong)]"
              >
                <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
                Recibo WhatsApp
              </button>

              <button
                type="button"
                disabled={exportingReceipt}
                onClick={() => void handleExportReceiptPdf(detail, detailPagos)}
                className="h-10 px-4 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] font-bold text-xs inline-flex items-center gap-1.5 hover:border-[#ffc107] hover:text-[var(--pq-accent-text)] disabled:opacity-60 transition"
              >
                <FileText className="w-3.5 h-3.5" aria-hidden="true" />
                {exportingReceipt ? 'Generando PDF...' : 'Recibo PDF'}
              </button>

              {esAdminODev &&
                detail.estado_entrega !== 'Entregado' &&
                detail.estado_entrega !== 'Cancelado' && (
                  <button
                    type="button"
                    onClick={() => setCancelPanelOpen((v) => !v)}
                    className="h-10 px-4 rounded-xl bg-[#ba1a1a] text-white font-bold text-xs inline-flex items-center gap-1.5 hover:brightness-110"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    Cancelar Pedido
                  </button>
                )}
            </div>

            {cancelPanelOpen && (
              <div className="rounded-2xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)]/35 p-4 space-y-3">
                <div className="font-display font-bold text-sm text-[var(--pq-danger-text)]">
                  Confirmar cancelación del Pedido #{detail.id_pedido}
                </div>
                <input
                  type="text"
                  maxLength={160}
                  value={cancelMotivo}
                  onChange={(e) => setCancelMotivo(e.target.value)}
                  placeholder="Motivo de cancelación (opcional)"
                  className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-3 text-xs"
                />
                {(detail.estado_entrega === 'En Cocina' || detail.estado_entrega === 'Listo') && (
                  <label className="flex items-center gap-2 text-xs cursor-pointer">
                    <input
                      type="checkbox"
                      checked={cancelReintegrar}
                      onChange={(e) => setCancelReintegrar(e.target.checked)}
                    />
                    <span>Reintegrar insumos al inventario (reversa FIFO)</span>
                  </label>
                )}
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={cancelOrderMutation.isPending}
                    onClick={() =>
                      cancelOrderMutation.mutate({
                        id: detail.id_pedido,
                        reintegrar:
                          (detail.estado_entrega === 'En Cocina' ||
                            detail.estado_entrega === 'Listo') &&
                          cancelReintegrar,
                      })
                    }
                    className="h-9 px-4 rounded-xl bg-[#ba1a1a] text-white font-bold text-xs"
                  >
                    {cancelOrderMutation.isPending ? 'Cancelando...' : 'Confirmar Cancelación'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCancelPanelOpen(false)}
                    className="h-9 px-4 rounded-xl border border-[var(--pq-border)] text-xs font-semibold"
                  >
                    Volver
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Modal Nuevo Pedido */}
      <Modal
        open={newOrderOpen}
        onClose={() => setNewOrderOpen(false)}
        title="Nuevo Pedido"
        subtitle="Selecciona cliente, fecha de entrega y productos (validación FIFO automática)."
        maxWidthClass="max-w-2xl"
      >
        <form onSubmit={handleNewOrderSubmit} noValidate className="space-y-4">
          {stockShortages.length > 0 && (
            <div className="rounded-xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)]/50 p-3 space-y-1.5 text-xs">
              <div className="font-bold text-[var(--pq-on-error-container)]">
                Stock insuficiente para producir este pedido:
              </div>
              {stockShortages.map((s, idx) => (
                <div key={idx} className="pq-num text-[var(--pq-on-surface)]">
                  <strong>{s.ingrediente}</strong> ({s.receta}): disponible {s.disponible} · requerido{' '}
                  {s.requerido}
                </div>
              ))}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="no-client">
                Cliente *
              </label>
              <select
                id="no-client"
                aria-invalid={Boolean(orderForm.formState.errors.id_cliente)}
                aria-describedby={orderForm.formState.errors.id_cliente ? 'no-client-err' : undefined}
                {...orderForm.register('id_cliente')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              >
                <option value="0">Selecciona un cliente...</option>
                {(clientesQuery.data ?? []).map((c) => (
                  <option key={c.id_cliente} value={c.id_cliente}>
                    {c.nombre} {c.apellido} ({c.cedula || 'S/C'})
                  </option>
                ))}
              </select>
              <FieldError id="no-client-err" message={orderForm.formState.errors.id_cliente?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="no-date">
                Fecha de entrega *
              </label>
              <input
                id="no-date"
                type="date"
                aria-invalid={Boolean(orderForm.formState.errors.fecha_entrega)}
                aria-describedby={orderForm.formState.errors.fecha_entrega ? 'no-date-err' : undefined}
                {...orderForm.register('fecha_entrega')}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="no-date-err" message={orderForm.formState.errors.fecha_entrega?.message} />
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
              Productos / Recetas
            </div>
            <FieldError id="no-detalles-err" message={orderForm.formState.errors.detalles?.message} />
            <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
              {(recetasQuery.data ?? []).map((r) => {
                const qty = newLines[r.id_receta] ?? 0;
                const precio = r.precio_sugerido != null ? parseFloat(String(r.precio_sugerido)) : 0;
                return (
                  <div
                    key={r.id_receta}
                    className="rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{r.nombre_receta}</div>
                      <div className="text-xs text-[var(--pq-accent-text)] font-bold">
                        <MoneyDisplay usd={precio} inline />
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...newLines,
                            [r.id_receta]: Math.max(0, (newLines[r.id_receta] ?? 0) - 1),
                          };
                          setNewLines(next);
                          syncOrderDetalles(next);
                        }}
                        aria-label={`Disminuir ${r.nombre_receta}`}
                        className="w-8 h-8 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] flex items-center justify-center"
                      >
                        <Minus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                      <span className="pq-num w-6 text-center font-bold text-sm">{qty}</span>
                      <button
                        type="button"
                        onClick={() => {
                          const next = {
                            ...newLines,
                            [r.id_receta]: (newLines[r.id_receta] ?? 0) + 1,
                          };
                          setNewLines(next);
                          syncOrderDetalles(next);
                        }}
                        aria-label={`Aumentar ${r.nombre_receta}`}
                        className="w-8 h-8 rounded-lg bg-[#ffc107] text-[#261a00] flex items-center justify-center font-bold"
                      >
                        <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[var(--pq-border)]">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="no-pago">
                Estado de pago inicial
              </label>
              <select
                id="no-pago"
                {...orderForm.register('estado_pago')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              >
                <option value="Pendiente">Pendiente</option>
                <option value="Abonado">Abonado</option>
                <option value="Pagado">Pagado</option>
              </select>
            </div>
            {watchedPayState === 'Abonado' && (
              <div>
                <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="no-abono">
                  Monto abonado (USD)
                </label>
                <input
                  id="no-abono"
                  type="number"
                  step="0.01"
                  min="0.01"
                  aria-invalid={Boolean(orderForm.formState.errors.monto_abonado)}
                  aria-describedby={orderForm.formState.errors.monto_abonado ? 'no-abono-err' : undefined}
                  {...orderForm.register('monto_abonado')}
                  className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
                />
                <FieldError id="no-abono-err" message={orderForm.formState.errors.monto_abonado?.message} />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-[var(--pq-border)]">
            <div>
              <div className="text-xs text-[var(--pq-on-surface-muted)]">Total estimado</div>
              <div className="font-display font-bold text-lg text-[var(--pq-accent-text)]">
                <MoneyDisplay usd={newOrderTotal} inline />
              </div>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setNewOrderOpen(false)}
                className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={createOrderMutation.isPending}
                className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60"
              >
                {createOrderMutation.isPending ? 'Validando...' : 'Crear Pedido'}
              </button>
            </div>
          </div>
        </form>
      </Modal>
    </div>
  );
}
