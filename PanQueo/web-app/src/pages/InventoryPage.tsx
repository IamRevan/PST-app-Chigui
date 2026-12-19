import { useMemo, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  ingredienteCreateSchema,
  ingredienteUpdateSchema,
  loteCreateSchema,
  type IngredienteCreateInput,
  type IngredienteUpdateInput,
  type LoteCreateInput,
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
  PackagePlus,
  Boxes,
  Eye,
  Clock,
  CheckCircle2,
  History,
  X,
} from 'lucide-react';
import { apiFetch, ApiError, fechaLocalYMD } from '../lib/api';
import type { AlertasResponse, Ingrediente, MovimientoInventario } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useToast } from '../context/ToastContext';
import { Drawer } from '../components/ui/Drawer';
import { ExportButtons } from '../components/ui/ExportButtons';
import { FieldError } from '../components/ui/FieldError';
import { Modal } from '../components/ui/Modal';
import { formatOriginalCurrency } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge, type BadgeTone } from '../components/ui/StateViews';
import { type ExportTablePayload } from '../lib/export';

type InventoryFilter = 'all' | 'low' | 'out' | 'expiring';
type InventoryTab = 'stock' | 'movimientos';

interface MovimientosPaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

type MovimientoWithIngrediente = MovimientoInventario & {
  id_ingrediente?: number;
  Ingrediente?: { nombre_ing?: string; unidad_medida?: string } | null;
};

interface MovimientosPageData {
  movimientos: MovimientoWithIngrediente[];
  pagination: MovimientosPaginationMeta;
}

const MOV_META: Record<string, { label: string; tone: BadgeTone }> = {
  compra: { label: 'Compra', tone: 'ok' },
  consumo_pedido: { label: 'Consumo pedido', tone: 'warn' },
  ajuste_manual: { label: 'Ajuste manual', tone: 'info' },
  reversa_cancelacion: { label: 'Reversa cancelación', tone: 'ok' },
  merma_produccion: { label: 'Merma producción', tone: 'err' },
};

export function InventoryPage() {
  const { esAdminODev, puedeGestionarCatalogo } = useAuth();
  const { tasaTrabajo, monedaTrabajo } = useCurrency();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [activeTab, setActiveTab] = useState<InventoryTab>('stock');
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const [selectedIngId, setSelectedIngId] = useState<number | null>(null);
  const [adjustInputs, setAdjustInputs] = useState<Record<number, string>>({});

  // Movimientos / Bitácora filters
  const [movFechaDesde, setMovFechaDesde] = useState('');
  const [movFechaHasta, setMovFechaHasta] = useState('');
  const [movTipo, setMovTipo] = useState('');
  const [movIngredienteId, setMovIngredienteId] = useState('');

  // Modals
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [ingModalOpen, setIngModalOpen] = useState(false);

  // Edit Ingredient inside Drawer
  const [editIngOpen, setEditIngOpen] = useState(false);

  const lotForm = useForm<LoteCreateInput>({
    resolver: zodResolver(loteCreateSchema) as Resolver<LoteCreateInput>,
    defaultValues: {
      id_ingrediente: 0,
      cantidad_actual: '' as unknown as number,
      fecha_ingreso: fechaLocalYMD(),
      fecha_venc: '',
      precio_compra_unitario: '' as unknown as number | null,
      moneda: 'USD',
    },
  });

  const editIngForm = useForm<IngredienteUpdateInput>({
    resolver: zodResolver(ingredienteUpdateSchema) as Resolver<IngredienteUpdateInput>,
    defaultValues: { nombre_ing: '', unidad_medida: '', stock_minimo: 0, categoria: '' },
  });

  const ingForm = useForm<IngredienteCreateInput>({
    resolver: zodResolver(ingredienteCreateSchema) as Resolver<IngredienteCreateInput>,
    defaultValues: {
      nombre_ing: '',
      unidad_medida: '',
      stock_minimo: '' as unknown as number,
      categoria: '',
    },
  });

  const ingredientesQuery = useQuery({
    queryKey: ['ingredientes'],
    queryFn: async () => {
      const res = await apiFetch<{ ingredientes?: Ingrediente[] } | Ingrediente[]>(
        '/inventario/ingredientes?limit=100',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.ingredientes ?? [];
    },
  });

  const alertasQuery = useQuery({
    queryKey: ['alertas'],
    queryFn: async () => {
      const res = await apiFetch<AlertasResponse>('/inventario/alertas');
      return res.data ?? {};
    },
  });

  const detailQuery = useQuery({
    queryKey: ['ingrediente-detalle', selectedIngId],
    enabled: selectedIngId !== null,
    queryFn: async () => {
      const [ingRes, movRes] = await Promise.all([
        apiFetch<Ingrediente>(`/inventario/ingredientes/${selectedIngId}`),
        apiFetch<{ movimientos?: MovimientoInventario[] }>(
          `/inventario/movimientos?id_ingrediente=${selectedIngId}&limit=20`,
        ).catch(() => null),
      ]);
      return {
        ingrediente: ingRes.data,
        movimientos: movRes?.data?.movimientos ?? [],
      };
    },
  });

  const movimientosQuery = useInfiniteQuery<
    MovimientosPageData,
    Error,
    InfiniteData<MovimientosPageData, number>,
    readonly [
      'inventario-movimientos',
      { movFechaDesde: string; movFechaHasta: string; movTipo: string; movIngredienteId: string },
    ],
    number
  >({
    queryKey: [
      'inventario-movimientos',
      { movFechaDesde, movFechaHasta, movTipo, movIngredienteId },
    ],
    enabled: activeTab === 'movimientos',
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const params = new URLSearchParams({
        page: String(pageParam),
        limit: '20',
      });
      if (movFechaDesde) params.set('fecha_desde', movFechaDesde);
      if (movFechaHasta) params.set('fecha_hasta', movFechaHasta);
      if (movTipo) params.set('tipo', movTipo);
      if (movIngredienteId) params.set('id_ingrediente', movIngredienteId);
      const res = await apiFetch<{
        movimientos?: MovimientoWithIngrediente[];
        pagination?: MovimientosPaginationMeta;
      }>(`/inventario/movimientos?${params.toString()}`);
      const movimientos = res.data?.movimientos ?? [];
      const total = res.data?.pagination?.total ?? movimientos.length;
      const limit = res.data?.pagination?.limit ?? 20;
      const page = res.data?.pagination?.page ?? pageParam;
      const totalPages = res.data?.pagination?.totalPages ?? Math.max(1, Math.ceil(total / limit));
      const hasMore = res.data?.pagination?.hasMore ?? page < totalPages;
      return {
        movimientos,
        pagination: { page, limit, total, totalPages, hasMore },
      };
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination.hasMore ? lastPage.pagination.page + 1 : undefined,
  });

  const adjustMutation = useMutation({
    mutationFn: async ({ idLote, nuevaCantidad }: { idLote: number; nuevaCantidad: number }) => {
      return apiFetch<{ anomalia?: { mensaje?: string } }>('/inventario/ajuste', {
        method: 'POST',
        body: JSON.stringify({
          id_lote: idLote,
          nueva_cantidad: nuevaCantidad,
          motivo: 'Ajuste manual desde web-app',
        }),
      });
    },
    onSuccess: (res, vars) => {
      const anomalia = res.data?.anomalia;
      if (anomalia?.mensaje) {
        showToast(`Ajustado, pero ojo: ${anomalia.mensaje}`, 'error');
      } else {
        showToast(`Lote #${vars.idLote} ajustado a ${vars.nuevaCantidad}`, 'success');
      }
      setAdjustInputs((prev) => ({ ...prev, [vars.idLote]: '' }));
      void queryClient.invalidateQueries({ queryKey: ['ingrediente-detalle', selectedIngId] });
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
      void queryClient.invalidateQueries({ queryKey: ['inventario-movimientos'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al ajustar el lote', 'error');
    },
  });

  const createLotMutation = useMutation({
    mutationFn: async (data: LoteCreateInput) => {
      return apiFetch('/inventario/lotes', {
        method: 'POST',
        body: JSON.stringify({
          id_ingrediente: data.id_ingrediente,
          cantidad_actual: data.cantidad_actual,
          fecha_ingreso: data.fecha_ingreso,
          fecha_venc: data.fecha_venc,
          precio_compra_unitario: data.precio_compra_unitario ?? null,
          moneda: data.moneda ?? 'USD',
        }),
      });
    },
    onSuccess: () => {
      showToast('Lote registrado (trazabilidad FEFO)', 'success');
      setLotModalOpen(false);
      lotForm.reset({
        id_ingrediente: 0,
        cantidad_actual: '' as unknown as number,
        fecha_ingreso: fechaLocalYMD(),
        fecha_venc: '',
        precio_compra_unitario: '' as unknown as number | null,
        moneda: 'USD',
      });
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
      void queryClient.invalidateQueries({ queryKey: ['inventario-movimientos'] });
      if (selectedIngId) {
        void queryClient.invalidateQueries({ queryKey: ['ingrediente-detalle', selectedIngId] });
      }
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al registrar el lote', 'error');
    },
  });

  const updateIngMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: IngredienteUpdateInput }) => {
      return apiFetch(`/inventario/ingredientes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nombre_ing: data.nombre_ing?.trim(),
          unidad_medida: data.unidad_medida?.trim(),
          stock_minimo: data.stock_minimo ?? 0,
          categoria: data.categoria?.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      showToast('Ingrediente actualizado', 'success');
      setEditIngOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['ingrediente-detalle', selectedIngId] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al actualizar ingrediente', 'error');
    },
  });

  const createIngMutation = useMutation({
    mutationFn: async (data: IngredienteCreateInput) => {
      return apiFetch('/inventario/ingredientes', {
        method: 'POST',
        body: JSON.stringify({
          nombre_ing: data.nombre_ing.trim(),
          unidad_medida: data.unidad_medida.trim(),
          stock_minimo: data.stock_minimo ?? 0,
          categoria: data.categoria?.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      showToast('Ingrediente creado correctamente', 'success');
      setIngModalOpen(false);
      ingForm.reset();
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al crear el ingrediente', 'error');
    },
  });

  const filteredItems = useMemo(() => {
    let items = ingredientesQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (q) {
      items = items.filter((item) => item.nombre_ing.toLowerCase().includes(q));
    }

    if (filter === 'low') {
      items = items.filter(
        (item) => parseFloat(String(item.stock_actual || 0)) <= parseFloat(String(item.stock_minimo || 0)),
      );
    } else if (filter === 'out') {
      items = items.filter((item) => parseFloat(String(item.stock_actual || 0)) <= 0);
    } else if (filter === 'expiring') {
      const proximos = alertasQuery.data?.proximosAVencer ?? [];
      const idsExp = new Set(
        proximos
          .map((a) =>
            Number(typeof a.ingrediente === 'object' ? a.ingrediente?.id_ingrediente : a.id_ingrediente),
          )
          .filter(Number.isFinite),
      );
      const namesExp = new Set(
        proximos
          .map((a) =>
            String(
              typeof a.ingrediente === 'object'
                ? a.ingrediente?.nombre_ing || ''
                : a.ingrediente || '',
            ).toLowerCase(),
          )
          .filter(Boolean),
      );
      items = items.filter(
        (item) =>
          idsExp.has(item.id_ingrediente) || namesExp.has(item.nombre_ing.toLowerCase()),
      );
    }
    return items;
  }, [ingredientesQuery.data, alertasQuery.data, search, filter]);

  const openLotModal = () => {
    const firstId = ingredientesQuery.data?.[0]?.id_ingrediente ?? 0;
    lotForm.reset({
      id_ingrediente: firstId,
      cantidad_actual: '' as unknown as number,
      fecha_ingreso: fechaLocalYMD(),
      fecha_venc: '',
      precio_compra_unitario: '' as unknown as number | null,
      moneda: 'USD',
    });
    setLotModalOpen(true);
  };

  const handleLotSubmit = lotForm.handleSubmit((data) => {
    if (data.fecha_venc < data.fecha_ingreso) {
      lotForm.setError('fecha_venc', {
        message: 'La fecha de vencimiento no puede ser anterior al ingreso',
      });
      return;
    }
    createLotMutation.mutate(data);
  });

  const handleIngSubmit = ingForm.handleSubmit((data) => {
    createIngMutation.mutate(data);
  });

  const filterChips: { id: InventoryFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'low', label: 'Stock Bajo' },
    { id: 'out', label: 'Sin Stock' },
    { id: 'expiring', label: 'Por Vencer' },
  ];

  const detailIng = detailQuery.data?.ingrediente;
  const detailLotes = detailIng?.LoteIngredientes ?? [];
  const detailMovs = detailQuery.data?.movimientos ?? [];

  const allMovimientos = useMemo(
    () => movimientosQuery.data?.pages.flatMap((page) => page.movimientos) ?? [],
    [movimientosQuery.data],
  );
  const totalMovimientos =
    movimientosQuery.data?.pages[0]?.pagination.total ?? allMovimientos.length;

  const buildInventoryExportPayload = (): ExportTablePayload => ({
    title: 'Inventario de Ingredientes',
    subtitle: `Filtro: ${filter} · ${filteredItems.length} ingrediente(s)`,
    filename: `panqueo-inventario-${fechaLocalYMD()}`,
    tasaBcv: tasaTrabajo,
    monedaBase: monedaTrabajo,
    columns: [
      { header: 'ID', key: 'id', align: 'left' },
      { header: 'Ingrediente', key: 'nombre', align: 'left' },
      { header: 'Categoría', key: 'categoria', align: 'left' },
      { header: 'Unidad', key: 'unidad', align: 'center' },
      { header: 'Stock Actual', key: 'stock', align: 'right' },
      { header: 'Stock Mínimo', key: 'minimo', align: 'right' },
      { header: 'Estado', key: 'estado', align: 'left' },
    ],
    rows: filteredItems.map((i) => {
      const stock = parseFloat(String(i.stock_actual ?? 0));
      const min = parseFloat(String(i.stock_minimo ?? 0));
      const estado = stock <= 0 ? 'Sin stock' : min > 0 && stock <= min ? 'Stock bajo' : 'OK';
      return {
        id: `#${i.id_ingrediente}`,
        nombre: i.nombre_ing,
        categoria: i.categoria || '—',
        unidad: i.unidad_medida,
        stock,
        minimo: min,
        estado,
      };
    }),
  });

  return (
    <div className="space-y-4 pq-enter">
      {/* Tabs Stock vs Movimientos / Bitácora */}
      <div
        className="inline-flex rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] p-1"
        role="tablist"
        aria-label="Secciones de inventario"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'stock'}
          onClick={() => setActiveTab('stock')}
          className={`h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
            activeTab === 'stock'
              ? 'bg-[#ffc107] text-[#261a00]'
              : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
          }`}
        >
          <Boxes className="w-3.5 h-3.5" aria-hidden="true" />
          Ingredientes y Stock
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'movimientos'}
          onClick={() => setActiveTab('movimientos')}
          className={`h-9 px-4 rounded-lg text-xs font-bold inline-flex items-center gap-1.5 transition ${
            activeTab === 'movimientos'
              ? 'bg-[#ffc107] text-[#261a00]'
              : 'text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]'
          }`}
        >
          <History className="w-3.5 h-3.5" aria-hidden="true" />
          Movimientos / Bitácora
        </button>
      </div>

      {activeTab === 'stock' ? (
        <>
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
              placeholder="Buscar ingrediente..."
              aria-label="Buscar ingredientes"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] pl-10 pr-3.5 text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtros de inventario">
            {filterChips.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setFilter(c.id)}
                className={`h-9 px-3.5 rounded-full text-xs font-bold border transition ${
                  filter === c.id
                    ? 'bg-[#ffc107] text-[#261a00] border-[#ffc107]'
                    : 'bg-[var(--pq-surface)] text-[var(--pq-on-surface-muted)] border-[var(--pq-border)] hover:border-[var(--pq-border-strong)]'
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <ExportButtons buildPayload={buildInventoryExportPayload} disabled={filteredItems.length === 0} />
          {puedeGestionarCatalogo && (
            <>
              <button
                type="button"
                onClick={() => setIngModalOpen(true)}
                className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] text-xs font-bold hover:border-[var(--pq-border-strong)] transition"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                Nuevo Ingrediente
              </button>
              <button
                type="button"
                onClick={openLotModal}
                className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 transition"
              >
                <PackagePlus className="w-4 h-4" aria-hidden="true" />
                Registrar Lote
              </button>
            </>
          )}
        </div>
      </div>

      {/* Cards */}
      {ingredientesQuery.isLoading ? (
        <LoadingCards count={6} />
      ) : ingredientesQuery.isError ? (
        <ErrorState
          message="Error al cargar inventario desde el servidor."
          onRetry={() => void ingredientesQuery.refetch()}
        />
      ) : filteredItems.length === 0 ? (
        <EmptyState
          icon={Boxes}
          title={filter === 'expiring' ? 'Sin vencimientos próximos' : 'Sin ingredientes'}
          message={
            filter === 'expiring'
              ? 'No hay ingredientes con lotes próximos a vencer.'
              : 'No se encontraron ingredientes con ese criterio.'
          }
          actionLabel={puedeGestionarCatalogo && filter === 'all' ? 'Registrar Lote' : undefined}
          onAction={puedeGestionarCatalogo && filter === 'all' ? openLotModal : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredItems.map((item) => {
            const stock = parseFloat(String(item.stock_actual || 0));
            const minStock = parseFloat(String(item.stock_minimo || 0));
            const isOut = stock <= 0;
            const isLow = stock <= minStock;
            const pct =
              minStock > 0
                ? Math.min(100, Math.round((stock / (minStock * 2)) * 100))
                : stock > 0
                  ? 100
                  : 0;
            const barColor = isOut
              ? 'bg-[#ba1a1a]'
              : isLow
                ? 'bg-[#ffc107]'
                : 'bg-emerald-600';

            return (
              <div
                key={item.id_ingrediente}
                className="pq-card pq-card-interactive rounded-2xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="font-display font-bold text-sm text-[var(--pq-on-surface)] truncate">
                      {item.nombre_ing}
                    </h3>
                    <p className="text-xs text-[var(--pq-on-surface-muted)]">
                      Unidad: {item.unidad_medida || '—'}
                      {item.categoria ? ` · ${item.categoria}` : ''}
                    </p>
                  </div>
                  <StatusBadge tone={isOut ? 'err' : isLow ? 'warn' : 'ok'}>
                    {isOut ? 'Sin Stock' : isLow ? 'Stock Bajo' : 'Óptimo'}
                  </StatusBadge>
                </div>

                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div
                      className={`pq-num font-display font-bold text-lg ${
                        isOut || isLow
                          ? 'text-[var(--pq-danger-text)]'
                          : 'text-[var(--pq-success-text)]'
                      }`}
                    >
                      {stock} {item.unidad_medida}
                    </div>
                    <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)]">
                      Mínimo: {minStock} {item.unidad_medida}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditIngOpen(false);
                      setSelectedIngId(item.id_ingrediente);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-bold text-[var(--pq-accent-text)] hover:underline"
                  >
                    <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                    Ver lotes
                  </button>
                </div>

                <div
                  className="h-2 w-full rounded-full bg-[var(--pq-surface-2)] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`Nivel de stock de ${item.nombre_ing}`}
                >
                  <div className={`h-full rounded-full ${barColor}`} style={{ width: `${pct}%` }} />
                </div>
              </div>
            );
          })}
        </div>
      )}
        </>
      ) : (
        /* Movimientos / Bitácora */
        <div className="space-y-4">
          {/* Filtros de movimientos */}
          <div className="pq-card rounded-2xl p-4 flex flex-wrap items-end gap-3">
            <div>
              <label
                htmlFor="mov-fecha-desde"
                className="block text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)] mb-1"
              >
                Desde
              </label>
              <input
                id="mov-fecha-desde"
                type="date"
                value={movFechaDesde}
                onChange={(e) => setMovFechaDesde(e.target.value)}
                className="pq-num h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="mov-fecha-hasta"
                className="block text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)] mb-1"
              >
                Hasta
              </label>
              <input
                id="mov-fecha-hasta"
                type="date"
                value={movFechaHasta}
                onChange={(e) => setMovFechaHasta(e.target.value)}
                className="pq-num h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs"
              />
            </div>
            <div>
              <label
                htmlFor="mov-tipo"
                className="block text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)] mb-1"
              >
                Tipo
              </label>
              <select
                id="mov-tipo"
                value={movTipo}
                onChange={(e) => setMovTipo(e.target.value)}
                className="h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs"
              >
                <option value="">Todos los tipos</option>
                <option value="compra">Compra</option>
                <option value="consumo_pedido">Consumo pedido</option>
                <option value="ajuste_manual">Ajuste manual</option>
                <option value="reversa_cancelacion">Reversa cancelación</option>
                <option value="merma_produccion">Merma producción</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="mov-ing"
                className="block text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)] mb-1"
              >
                Ingrediente
              </label>
              <select
                id="mov-ing"
                value={movIngredienteId}
                onChange={(e) => setMovIngredienteId(e.target.value)}
                className="h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs max-w-[200px]"
              >
                <option value="">Todos</option>
                {(ingredientesQuery.data ?? []).map((ing) => (
                  <option key={ing.id_ingrediente} value={ing.id_ingrediente}>
                    {ing.nombre_ing}
                  </option>
                ))}
              </select>
            </div>
            {(movFechaDesde || movFechaHasta || movTipo || movIngredienteId) && (
              <button
                type="button"
                onClick={() => {
                  setMovFechaDesde('');
                  setMovFechaHasta('');
                  setMovTipo('');
                  setMovIngredienteId('');
                }}
                className="h-9 px-3 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)] inline-flex items-center gap-1 transition"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
                Limpiar
              </button>
            )}
            {!movimientosQuery.isLoading && !movimientosQuery.isError && (
              <span className="pq-num text-xs text-[var(--pq-on-surface-muted)] sm:ml-auto self-center">
                Mostrando {allMovimientos.length} de {totalMovimientos}
              </span>
            )}
          </div>

          {/* Lista de movimientos */}
          {movimientosQuery.isLoading ? (
            <LoadingCards count={4} />
          ) : movimientosQuery.isError ? (
            <ErrorState
              message="No se pudo cargar la bitácora de movimientos."
              onRetry={() => void movimientosQuery.refetch()}
            />
          ) : allMovimientos.length === 0 ? (
            <EmptyState
              icon={History}
              title="Sin movimientos en este rango"
              message="No se encontraron movimientos de inventario con los filtros seleccionados."
            />
          ) : (
            <>
              <div className="pq-card rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="pq-num w-full text-xs">
                    <thead className="bg-[var(--pq-surface-1)] border-b border-[var(--pq-border)] text-[var(--pq-on-surface-muted)]">
                      <tr>
                        <th className="px-4 py-2.5 text-left">Fecha</th>
                        <th className="px-4 py-2.5 text-left">Ingrediente</th>
                        <th className="px-4 py-2.5 text-left">Tipo</th>
                        <th className="px-4 py-2.5 text-right">Delta</th>
                        <th className="px-4 py-2.5 text-right">Stock Final</th>
                        <th className="px-4 py-2.5 text-left">Motivo / Usuario</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--pq-border)]">
                      {allMovimientos.map((m, idx) => {
                        const meta = MOV_META[m.tipo] ?? {
                          label: m.tipo,
                          tone: 'info' as BadgeTone,
                        };
                        const delta = parseFloat(String(m.cantidad_delta || 0));
                        const fecha = String(m.created_at || m.createdAt || '')
                          .slice(0, 16)
                          .replace('T', ' ');
                        const ingName = m.Ingrediente?.nombre_ing || (m.id_ingrediente ? `Ingrediente #${m.id_ingrediente}` : '—');
                        const unidad = m.Ingrediente?.unidad_medida || '';
                        const usr = m.Usuario
                          ? `${m.Usuario.nombre || ''} ${m.Usuario.apellido || ''}`.trim()
                          : '';
                        return (
                          <tr key={m.id_movimiento ?? idx} className="hover:bg-[var(--pq-surface-1)]/60">
                            <td className="px-4 py-2.5 whitespace-nowrap text-[var(--pq-on-surface-muted)]">
                              {fecha || '—'}
                            </td>
                            <td className="px-4 py-2.5 font-semibold text-[var(--pq-on-surface)]">
                              {ingName}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-bold whitespace-nowrap ${
                                delta >= 0
                                  ? 'text-[var(--pq-success-text)]'
                                  : 'text-[var(--pq-danger-text)]'
                              }`}
                            >
                              {delta > 0 ? '+' : ''}
                              {delta} {unidad}
                            </td>
                            <td className="px-4 py-2.5 text-right whitespace-nowrap text-[var(--pq-on-surface)]">
                              {m.stock_resultante != null
                                ? `${parseFloat(String(m.stock_resultante))} ${unidad}`
                                : '—'}
                            </td>
                            <td className="px-4 py-2.5 text-[var(--pq-on-surface-muted)] max-w-xs truncate">
                              {m.motivo || '—'}
                              {usr ? ` · ${usr}` : ''}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Paginación infinita */}
              <div className="flex flex-col sm:flex-row items-center justify-between gap-2 pt-1">
                <span className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                  Mostrando {allMovimientos.length} de {totalMovimientos}
                </span>
                {movimientosQuery.hasNextPage && (
                  <button
                    type="button"
                    disabled={movimientosQuery.isFetchingNextPage}
                    onClick={() => void movimientosQuery.fetchNextPage()}
                    className="h-10 px-5 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] hover:border-[#ffc107] hover:text-[var(--pq-accent-text)] text-xs font-bold transition disabled:opacity-60"
                  >
                    {movimientosQuery.isFetchingNextPage
                      ? 'Cargando...'
                      : 'Cargar más movimientos'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      )}

      {/* Drawer Detalle Ingrediente / Lotes / Movimientos */}
      <Drawer
        open={selectedIngId !== null}
        onClose={() => {
          setSelectedIngId(null);
          setEditIngOpen(false);
        }}
        title={detailIng?.nombre_ing || 'Detalle de Ingrediente'}
        subtitle={
          detailIng
            ? `Stock actual: ${parseFloat(String(detailIng.stock_actual ?? 0))} ${detailIng.unidad_medida} · Mínimo: ${parseFloat(String(detailIng.stock_minimo ?? 0))}`
            : 'Lotes FEFO y bitácora de movimientos'
        }
      >
        {detailQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : detailQuery.isError ? (
          <ErrorState
            message="No se pudo cargar el detalle del ingrediente."
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailIng ? (
          <div className="space-y-5">
            {puedeGestionarCatalogo && (
              <section className="rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3.5 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-xs text-[var(--pq-on-surface-muted)]">
                    Unidad: <strong className="text-[var(--pq-on-surface)]">{detailIng.unidad_medida}</strong>
                    {detailIng.categoria ? ` · ${detailIng.categoria}` : ''}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if (!editIngOpen) {
                        editIngForm.reset({
                          nombre_ing: detailIng.nombre_ing || '',
                          unidad_medida: detailIng.unidad_medida || '',
                          stock_minimo: parseFloat(String(detailIng.stock_minimo ?? 0)),
                          categoria: detailIng.categoria || '',
                        });
                      }
                      setEditIngOpen((v) => !v);
                    }}
                    className="text-xs font-bold text-[var(--pq-accent-text)] hover:underline"
                  >
                    {editIngOpen ? 'Cancelar edición' : 'Editar ingrediente'}
                  </button>
                </div>

                {editIngOpen && (
                  <form
                    onSubmit={editIngForm.handleSubmit((data) => {
                      updateIngMutation.mutate({ id: detailIng.id_ingrediente, data });
                    })}
                    noValidate
                    className="space-y-2.5 pt-2 border-t border-[var(--pq-border)]"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <input
                          type="text"
                          placeholder="Nombre"
                          aria-label="Nombre del ingrediente"
                          aria-invalid={Boolean(editIngForm.formState.errors.nombre_ing)}
                          aria-describedby={editIngForm.formState.errors.nombre_ing ? 'edit-ing-name-err' : undefined}
                          {...editIngForm.register('nombre_ing')}
                          className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                        />
                        <FieldError id="edit-ing-name-err" message={editIngForm.formState.errors.nombre_ing?.message} />
                      </div>
                      <div>
                        <input
                          type="text"
                          placeholder="Unidad"
                          aria-label="Unidad de medida"
                          aria-invalid={Boolean(editIngForm.formState.errors.unidad_medida)}
                          aria-describedby={editIngForm.formState.errors.unidad_medida ? 'edit-ing-unit-err' : undefined}
                          {...editIngForm.register('unidad_medida')}
                          className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                        />
                        <FieldError id="edit-ing-unit-err" message={editIngForm.formState.errors.unidad_medida?.message} />
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Stock mínimo"
                          aria-label="Stock mínimo"
                          aria-invalid={Boolean(editIngForm.formState.errors.stock_minimo)}
                          aria-describedby={editIngForm.formState.errors.stock_minimo ? 'edit-ing-min-err' : undefined}
                          {...editIngForm.register('stock_minimo')}
                          className="pq-num w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                        />
                        <FieldError id="edit-ing-min-err" message={editIngForm.formState.errors.stock_minimo?.message} />
                      </div>
                      <div>
                        <input
                          type="text"
                          placeholder="Categoría (opcional)"
                          aria-label="Categoría"
                          {...editIngForm.register('categoria')}
                          className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={updateIngMutation.isPending}
                      className="h-9 px-4 rounded-lg bg-[#ffc107] text-[#261a00] font-bold text-xs hover:brightness-95 disabled:opacity-60"
                    >
                      {updateIngMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                    </button>
                  </form>
                )}
              </section>
            )}

            {/* Lotes FEFO */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                Lotes (orden FEFO)
              </h3>
              {detailLotes.length === 0 ? (
                <div className="rounded-xl bg-[var(--pq-surface-1)] p-4 text-xs text-[var(--pq-on-surface-muted)]">
                  Sin lotes registrados para este ingrediente.
                </div>
              ) : (
                detailLotes.map((l) => {
                  const cant = parseFloat(String(l.cantidad_actual || 0));
                  const venc = l.fecha_venc ? String(l.fecha_venc).slice(0, 10) : '—';
                  const dias = l.fecha_venc
                    ? Math.ceil((new Date(l.fecha_venc).getTime() - Date.now()) / 86_400_000)
                    : null;
                  const vencePronto = dias !== null && dias <= 7;
                  return (
                    <div
                      key={l.id_lote}
                      className="rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3.5 space-y-2.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="pq-num font-bold text-sm text-[var(--pq-on-surface)]">
                            Lote #{l.id_lote} · {cant} {detailIng.unidad_medida}
                          </div>
                          <div className="pq-num text-xs text-[var(--pq-on-surface-muted)] flex items-center gap-1.5 mt-0.5">
                            <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                            Vence {venc}
                            {dias !== null && ` (${dias >= 0 ? `${dias}d` : 'VENCIDO'})`}
                            {l.precio_compra_unitario
                              ? ` · ${formatOriginalCurrency(l.precio_compra_unitario, l.moneda || 'USD')}`
                              : ''}
                          </div>
                        </div>
                        {vencePronto && (
                          <StatusBadge tone={dias !== null && dias < 0 ? 'err' : 'warn'}>
                            {dias !== null && dias < 0 ? 'VENCIDO' : 'PRÓXIMO'}
                          </StatusBadge>
                        )}
                      </div>

                      {esAdminODev && (
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Cantidad real"
                            aria-label={`Cantidad real para lote ${l.id_lote}`}
                            value={adjustInputs[l.id_lote] ?? ''}
                            onChange={(e) =>
                              setAdjustInputs((prev) => ({ ...prev, [l.id_lote]: e.target.value }))
                            }
                            className="pq-num flex-1 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                          />
                          <button
                            type="button"
                            disabled={adjustMutation.isPending}
                            onClick={() => {
                              const val = parseFloat(adjustInputs[l.id_lote] ?? '');
                              if (!Number.isFinite(val) || val < 0) {
                                return showToast('Ingresa una cantidad real válida (>= 0)', 'error');
                              }
                              adjustMutation.mutate({ idLote: l.id_lote, nuevaCantidad: val });
                            }}
                            className="h-9 px-3 rounded-lg bg-[#785900] text-white text-xs font-bold hover:brightness-110 disabled:opacity-60"
                          >
                            Ajustar
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </section>

            {/* Bitácora de movimientos */}
            <section className="space-y-2.5">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                Bitácora de Movimientos
              </h3>
              {detailMovs.length === 0 ? (
                <div className="rounded-xl bg-[var(--pq-surface-1)] p-4 text-xs text-[var(--pq-on-surface-muted)] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[var(--pq-success-text)]" aria-hidden="true" />
                  Sin movimientos registrados aún para este ingrediente.
                </div>
              ) : (
                <div className="space-y-2">
                  {detailMovs.map((m, i) => {
                    const meta = MOV_META[m.tipo] ?? { label: m.tipo, tone: 'info' as BadgeTone };
                    const delta = parseFloat(String(m.cantidad_delta || 0));
                    const fecha = String(m.created_at || m.createdAt || '')
                      .slice(0, 16)
                      .replace('T', ' ');
                    const usr = m.Usuario
                      ? `${m.Usuario.nombre || ''} ${m.Usuario.apellido || ''}`.trim()
                      : '';
                    return (
                      <div
                        key={m.id_movimiento ?? i}
                        className="rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3 text-xs space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <StatusBadge tone={meta.tone}>{meta.label}</StatusBadge>
                          <span
                            className={`pq-num font-bold ${
                              delta >= 0
                                ? 'text-[var(--pq-success-text)]'
                                : 'text-[var(--pq-danger-text)]'
                            }`}
                          >
                            {delta > 0 ? '+' : ''}
                            {delta} {detailIng.unidad_medida}
                          </span>
                        </div>
                        {m.motivo && (
                          <div className="text-[var(--pq-on-surface)]">{m.motivo}</div>
                        )}
                        <div className="pq-num flex items-center justify-between text-[11px] text-[var(--pq-on-surface-muted)]">
                          <span>
                            {usr ? `${usr} · ` : ''}
                            {fecha || '—'}
                          </span>
                          {m.stock_resultante != null && (
                            <span>
                              Stock: {parseFloat(String(m.stock_resultante))} {detailIng.unidad_medida}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          </div>
        ) : null}
      </Drawer>

      {/* Modal Registrar Lote */}
      <Modal
        open={lotModalOpen}
        onClose={() => setLotModalOpen(false)}
        title="Registrar Lote"
        subtitle="Ingresa un nuevo lote con fecha de vencimiento para trazabilidad FEFO."
      >
        <form onSubmit={handleLotSubmit} noValidate className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-ing">
              Ingrediente *
            </label>
            <select
              id="lot-ing"
              aria-invalid={Boolean(lotForm.formState.errors.id_ingrediente)}
              aria-describedby={lotForm.formState.errors.id_ingrediente ? 'lot-ing-err' : undefined}
              {...lotForm.register('id_ingrediente')}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            >
              <option value="0">Selecciona un ingrediente...</option>
              {(ingredientesQuery.data ?? []).map((ing) => (
                <option key={ing.id_ingrediente} value={ing.id_ingrediente}>
                  {ing.nombre_ing} ({ing.unidad_medida})
                </option>
              ))}
            </select>
            <FieldError id="lot-ing-err" message={lotForm.formState.errors.id_ingrediente?.message} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-qty">
                Cantidad *
              </label>
              <input
                id="lot-qty"
                type="number"
                step="0.01"
                min="0.01"
                aria-invalid={Boolean(lotForm.formState.errors.cantidad_actual)}
                aria-describedby={lotForm.formState.errors.cantidad_actual ? 'lot-qty-err' : undefined}
                {...lotForm.register('cantidad_actual')}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="lot-qty-err" message={lotForm.formState.errors.cantidad_actual?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-coin">
                Moneda
              </label>
              <select
                id="lot-coin"
                {...lotForm.register('moneda')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              >
                <option value="USD">USD ($)</option>
                <option value="Bs">Bs. (VES)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-entry">
                Fecha ingreso *
              </label>
              <input
                id="lot-entry"
                type="date"
                aria-invalid={Boolean(lotForm.formState.errors.fecha_ingreso)}
                aria-describedby={lotForm.formState.errors.fecha_ingreso ? 'lot-entry-err' : undefined}
                {...lotForm.register('fecha_ingreso')}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="lot-entry-err" message={lotForm.formState.errors.fecha_ingreso?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-expiry">
                Fecha vencimiento *
              </label>
              <input
                id="lot-expiry"
                type="date"
                aria-invalid={Boolean(lotForm.formState.errors.fecha_venc)}
                aria-describedby={lotForm.formState.errors.fecha_venc ? 'lot-expiry-err' : undefined}
                {...lotForm.register('fecha_venc')}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="lot-expiry-err" message={lotForm.formState.errors.fecha_venc?.message} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-price">
              Precio compra unitario (opcional)
            </label>
            <input
              id="lot-price"
              type="number"
              step="0.01"
              min="0"
              aria-invalid={Boolean(lotForm.formState.errors.precio_compra_unitario)}
              aria-describedby={lotForm.formState.errors.precio_compra_unitario ? 'lot-price-err' : undefined}
              {...lotForm.register('precio_compra_unitario')}
              placeholder="0.00"
              className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="lot-price-err" message={lotForm.formState.errors.precio_compra_unitario?.message} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setLotModalOpen(false)}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createLotMutation.isPending}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60"
            >
              {createLotMutation.isPending ? 'Registrando...' : 'Registrar Lote'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Modal Nuevo Ingrediente */}
      <Modal
        open={ingModalOpen}
        onClose={() => setIngModalOpen(false)}
        title="Nuevo Ingrediente"
        subtitle="Agrega un insumo al catálogo de inventario."
      >
        <form onSubmit={handleIngSubmit} noValidate className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-nombre">
              Nombre del ingrediente *
            </label>
            <input
              id="ni-nombre"
              type="text"
              aria-invalid={Boolean(ingForm.formState.errors.nombre_ing)}
              aria-describedby={ingForm.formState.errors.nombre_ing ? 'ni-nombre-err' : undefined}
              {...ingForm.register('nombre_ing')}
              placeholder="Ej: Harina de trigo"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="ni-nombre-err" message={ingForm.formState.errors.nombre_ing?.message} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-unidad">
                Unidad de medida *
              </label>
              <input
                id="ni-unidad"
                type="text"
                aria-invalid={Boolean(ingForm.formState.errors.unidad_medida)}
                aria-describedby={ingForm.formState.errors.unidad_medida ? 'ni-unidad-err' : undefined}
                {...ingForm.register('unidad_medida')}
                placeholder="kg, g, ml, unidad"
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="ni-unidad-err" message={ingForm.formState.errors.unidad_medida?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-minimo">
                Stock mínimo
              </label>
              <input
                id="ni-minimo"
                type="number"
                step="0.01"
                min="0"
                aria-invalid={Boolean(ingForm.formState.errors.stock_minimo)}
                aria-describedby={ingForm.formState.errors.stock_minimo ? 'ni-minimo-err' : undefined}
                {...ingForm.register('stock_minimo')}
                placeholder="0"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="ni-minimo-err" message={ingForm.formState.errors.stock_minimo?.message} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-cat">
              Categoría (opcional)
            </label>
            <input
              id="ni-cat"
              type="text"
              {...ingForm.register('categoria')}
              placeholder="Secos, Lácteos, Empaque..."
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setIngModalOpen(false)}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createIngMutation.isPending}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60"
            >
              {createIngMutation.isPending ? 'Guardando...' : 'Crear Ingrediente'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
