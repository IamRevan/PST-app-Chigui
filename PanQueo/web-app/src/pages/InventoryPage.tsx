import React, { useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  Plus,
  PackagePlus,
  Boxes,
  Eye,
  Clock,
  CheckCircle2,
} from 'lucide-react';
import { apiFetch, ApiError, fechaLocalYMD } from '../lib/api';
import type { AlertasResponse, Ingrediente, MovimientoInventario } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Drawer } from '../components/ui/Drawer';
import { Modal } from '../components/ui/Modal';
import { formatOriginalCurrency } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge, type BadgeTone } from '../components/ui/StateViews';

type InventoryFilter = 'all' | 'low' | 'out' | 'expiring';

const MOV_META: Record<string, { label: string; tone: BadgeTone }> = {
  compra: { label: 'Compra', tone: 'ok' },
  consumo_pedido: { label: 'Consumo pedido', tone: 'warn' },
  ajuste_manual: { label: 'Ajuste manual', tone: 'info' },
  reversa_cancelacion: { label: 'Reversa cancelación', tone: 'ok' },
  merma_produccion: { label: 'Merma producción', tone: 'err' },
};

export function InventoryPage() {
  const { esAdminODev, puedeGestionarCatalogo } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<InventoryFilter>('all');
  const [selectedIngId, setSelectedIngId] = useState<number | null>(null);
  const [adjustInputs, setAdjustInputs] = useState<Record<number, string>>({});

  // Modals
  const [lotModalOpen, setLotModalOpen] = useState(false);
  const [ingModalOpen, setIngModalOpen] = useState(false);

  // Lot Form
  const [lotIngId, setLotIngId] = useState('');
  const [lotQty, setLotQty] = useState('');
  const [lotEntry, setLotEntry] = useState(fechaLocalYMD());
  const [lotExpiry, setLotExpiry] = useState('');
  const [lotPrice, setLotPrice] = useState('');
  const [lotCoin, setLotCoin] = useState<'USD' | 'Bs'>('USD');

  // Edit Ingredient inside Drawer
  const [editIngOpen, setEditIngOpen] = useState(false);
  const [editIngName, setEditIngName] = useState('');
  const [editIngUnit, setEditIngUnit] = useState('');
  const [editIngMin, setEditIngMin] = useState('');
  const [editIngCategory, setEditIngCategory] = useState('');

  // New Ingredient Form
  const [ingName, setIngName] = useState('');
  const [ingUnit, setIngUnit] = useState('');
  const [ingMin, setIngMin] = useState('');
  const [ingCategory, setIngCategory] = useState('');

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
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al ajustar el lote', 'error');
    },
  });

  const createLotMutation = useMutation({
    mutationFn: async () => {
      return apiFetch('/inventario/lotes', {
        method: 'POST',
        body: JSON.stringify({
          id_ingrediente: Number(lotIngId),
          cantidad_actual: parseFloat(lotQty),
          fecha_ingreso: lotEntry,
          fecha_venc: lotExpiry,
          precio_compra_unitario:
            lotPrice.trim() !== '' && Number.isFinite(parseFloat(lotPrice)) && parseFloat(lotPrice) >= 0
              ? parseFloat(lotPrice)
              : null,
          moneda: lotCoin,
        }),
      });
    },
    onSuccess: () => {
      showToast('Lote registrado (trazabilidad FEFO)', 'success');
      setLotModalOpen(false);
      setLotQty('');
      setLotExpiry('');
      setLotPrice('');
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
      if (selectedIngId) {
        void queryClient.invalidateQueries({ queryKey: ['ingrediente-detalle', selectedIngId] });
      }
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al registrar el lote', 'error');
    },
  });

  const updateIngMutation = useMutation({
    mutationFn: async (id: number) => {
      return apiFetch(`/inventario/ingredientes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nombre_ing: editIngName.trim(),
          unidad_medida: editIngUnit.trim(),
          stock_minimo: parseFloat(editIngMin) || 0,
          categoria: editIngCategory.trim() || null,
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
    mutationFn: async () => {
      return apiFetch('/inventario/ingredientes', {
        method: 'POST',
        body: JSON.stringify({
          nombre_ing: ingName.trim(),
          unidad_medida: ingUnit.trim(),
          stock_minimo: parseFloat(ingMin) || 0,
          categoria: ingCategory.trim() || null,
        }),
      });
    },
    onSuccess: () => {
      showToast('Ingrediente creado correctamente', 'success');
      setIngModalOpen(false);
      setIngName('');
      setIngUnit('');
      setIngMin('');
      setIngCategory('');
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
    const firstId = ingredientesQuery.data?.[0]?.id_ingrediente;
    if (!lotIngId && firstId) setLotIngId(String(firstId));
    setLotEntry(fechaLocalYMD());
    setLotCoin('USD');
    setLotModalOpen(true);
  };

  const handleLotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const qty = parseFloat(lotQty);
    if (!lotIngId) return showToast('Selecciona un ingrediente', 'error');
    if (!qty || qty <= 0) return showToast('Ingresa una cantidad válida', 'error');
    if (!lotEntry || !lotExpiry) return showToast('Indica fechas de ingreso y vencimiento', 'error');
    if (lotExpiry < lotEntry) {
      return showToast('La fecha de vencimiento no puede ser anterior al ingreso', 'error');
    }
    createLotMutation.mutate();
  };

  const handleIngSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ingName.trim() || !ingUnit.trim()) {
      return showToast('El nombre y la unidad de medida son obligatorios', 'error');
    }
    createIngMutation.mutate();
  };

  const filterChips: { id: InventoryFilter; label: string }[] = [
    { id: 'all', label: 'Todos' },
    { id: 'low', label: 'Stock Bajo' },
    { id: 'out', label: 'Sin Stock' },
    { id: 'expiring', label: 'Por Vencer' },
  ];

  const detailIng = detailQuery.data?.ingrediente;
  const detailLotes = detailIng?.LoteIngredientes ?? [];
  const detailMovs = detailQuery.data?.movimientos ?? [];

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

        {puedeGestionarCatalogo && (
          <div className="flex items-center gap-2 shrink-0">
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
          </div>
        )}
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
                        setEditIngName(detailIng.nombre_ing || '');
                        setEditIngUnit(detailIng.unidad_medida || '');
                        setEditIngMin(String(parseFloat(String(detailIng.stock_minimo ?? 0))));
                        setEditIngCategory(detailIng.categoria || '');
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
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (!editIngName.trim() || !editIngUnit.trim()) {
                        return showToast('Nombre y unidad son obligatorios', 'error');
                      }
                      updateIngMutation.mutate(detailIng.id_ingrediente);
                    }}
                    className="space-y-2.5 pt-2 border-t border-[var(--pq-border)]"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="text"
                        required
                        value={editIngName}
                        onChange={(e) => setEditIngName(e.target.value)}
                        placeholder="Nombre"
                        aria-label="Nombre del ingrediente"
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        required
                        value={editIngUnit}
                        onChange={(e) => setEditIngUnit(e.target.value)}
                        placeholder="Unidad"
                        aria-label="Unidad de medida"
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={editIngMin}
                        onChange={(e) => setEditIngMin(e.target.value)}
                        placeholder="Stock mínimo"
                        aria-label="Stock mínimo"
                        className="pq-num h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                      />
                      <input
                        type="text"
                        value={editIngCategory}
                        onChange={(e) => setEditIngCategory(e.target.value)}
                        placeholder="Categoría (opcional)"
                        aria-label="Categoría"
                        className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs"
                      />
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
        <form onSubmit={handleLotSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-ing">
              Ingrediente *
            </label>
            <select
              id="lot-ing"
              value={lotIngId}
              onChange={(e) => setLotIngId(e.target.value)}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            >
              <option value="">Selecciona un ingrediente...</option>
              {(ingredientesQuery.data ?? []).map((ing) => (
                <option key={ing.id_ingrediente} value={ing.id_ingrediente}>
                  {ing.nombre_ing} ({ing.unidad_medida})
                </option>
              ))}
            </select>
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
                required
                value={lotQty}
                onChange={(e) => setLotQty(e.target.value)}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-coin">
                Moneda
              </label>
              <select
                id="lot-coin"
                value={lotCoin}
                onChange={(e) => setLotCoin(e.target.value as 'USD' | 'Bs')}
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
                required
                value={lotEntry}
                onChange={(e) => setLotEntry(e.target.value)}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="lot-expiry">
                Fecha vencimiento *
              </label>
              <input
                id="lot-expiry"
                type="date"
                required
                value={lotExpiry}
                onChange={(e) => setLotExpiry(e.target.value)}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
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
              value={lotPrice}
              onChange={(e) => setLotPrice(e.target.value)}
              placeholder="0.00"
              className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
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
        <form onSubmit={handleIngSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-nombre">
              Nombre del ingrediente *
            </label>
            <input
              id="ni-nombre"
              type="text"
              required
              value={ingName}
              onChange={(e) => setIngName(e.target.value)}
              placeholder="Ej: Harina de trigo"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-unidad">
                Unidad de medida *
              </label>
              <input
                id="ni-unidad"
                type="text"
                required
                value={ingUnit}
                onChange={(e) => setIngUnit(e.target.value)}
                placeholder="kg, g, ml, unidad"
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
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
                value={ingMin}
                onChange={(e) => setIngMin(e.target.value)}
                placeholder="0"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="ni-cat">
              Categoría (opcional)
            </label>
            <input
              id="ni-cat"
              type="text"
              value={ingCategory}
              onChange={(e) => setIngCategory(e.target.value)}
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
