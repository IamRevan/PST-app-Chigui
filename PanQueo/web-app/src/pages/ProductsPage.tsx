import React, { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CakeSlice,
  Plus,
  Edit3,
  Trash2,
  Eye,
  Calculator,
  Boxes,
  X,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { Ingrediente, Receta } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Drawer } from '../components/ui/Drawer';
import { Modal } from '../components/ui/Modal';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

interface RecipeIngDraft {
  id_ingrediente: number;
  nombre_ing: string;
  unidad_medida: string;
  cantidad_requerida: number;
}

export function ProductsPage() {
  const { esAdminODev, puedeGestionarCatalogo } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [detailId, setDetailId] = useState<number | null>(null);
  const [toolResult, setToolResult] = useState<{
    type: 'stock' | 'costo';
    data: Record<string, unknown>;
  } | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [nombre, setNombre] = useState('');
  const [instrucciones, setInstrucciones] = useState('');
  const [rendimiento, setRendimiento] = useState('1');
  const [precio, setPrecio] = useState('');
  const [draftIngs, setDraftIngs] = useState<RecipeIngDraft[]>([]);
  const [pickIngId, setPickIngId] = useState('');
  const [pickQty, setPickQty] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  const recetasQuery = useQuery({
    queryKey: ['recetas'],
    queryFn: async () => {
      const res = await apiFetch<{ recetas?: Receta[]; items?: Receta[] } | Receta[]>(
        '/recetas?limit=50',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.recetas ?? res.data?.items ?? [];
    },
  });

  const ingredientesQuery = useQuery({
    queryKey: ['ingredientes'],
    enabled: editorOpen,
    queryFn: async () => {
      const res = await apiFetch<{ ingredientes?: Ingrediente[] } | Ingrediente[]>(
        '/inventario/ingredientes?limit=100',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.ingredientes ?? [];
    },
  });

  const detailQuery = useQuery({
    queryKey: ['receta-detalle', detailId],
    enabled: detailId !== null,
    queryFn: async () => {
      const res = await apiFetch<Receta>(`/recetas/${detailId}`);
      return res.data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        nombre_receta: nombre.trim(),
        instrucciones: instrucciones.trim(),
        rendimiento: rendimiento.trim() || '1',
        precio_sugerido: precio.trim() && Number.isFinite(parseFloat(precio)) ? parseFloat(precio) : null,
        ingredientes: draftIngs.map((i) => ({
          id_ingrediente: i.id_ingrediente,
          cantidad_requerida: i.cantidad_requerida,
        })),
      };
      if (editingId) {
        return apiFetch(`/recetas/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify(payload),
        });
      }
      return apiFetch('/recetas', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
    },
    onSuccess: () => {
      showToast(editingId ? 'Producto actualizado' : 'Producto creado', 'success');
      setEditorOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['recetas'] });
      if (detailId) void queryClient.invalidateQueries({ queryKey: ['receta-detalle', detailId] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al guardar el producto', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: number) => apiFetch(`/recetas/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      showToast('Producto eliminado', 'success');
      setConfirmDeleteId(null);
      void queryClient.invalidateQueries({ queryKey: ['recetas'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo eliminar', 'error');
    },
  });

  const openEditor = async (recetaId: number | null = null) => {
    setEditingId(recetaId);
    setPickIngId('');
    setPickQty('');
    if (recetaId) {
      try {
        const res = await apiFetch<Receta>(`/recetas/${recetaId}`);
        const r = res.data;
        setNombre(r?.nombre_receta || '');
        setInstrucciones(r?.instrucciones || '');
        setRendimiento(String(r?.rendimiento || '1'));
        setPrecio(r?.precio_sugerido != null ? String(r.precio_sugerido) : '');
        const rawIngs = r?.RecetaIngredientes ?? r?.Ingredientes ?? [];
        setDraftIngs(
          rawIngs.map((ri) => ({
            id_ingrediente: ri.id_ingrediente,
            nombre_ing:
              ri.Ingrediente?.nombre_ing ||
              ri.nombre_ing ||
              `Ingrediente #${ri.id_ingrediente}`,
            unidad_medida: ri.Ingrediente?.unidad_medida || ri.unidad_medida || '',
            cantidad_requerida: parseFloat(String(ri.cantidad_requerida || 0)),
          })),
        );
      } catch (err) {
        showToast(err instanceof ApiError ? err.message : 'Error cargando receta', 'error');
        return;
      }
    } else {
      setNombre('');
      setInstrucciones('');
      setRendimiento('1');
      setPrecio('');
      setDraftIngs([]);
    }
    setEditorOpen(true);
  };

  const addDraftIng = () => {
    const id = Number(pickIngId);
    const qty = parseFloat(pickQty);
    if (!id) return showToast('Selecciona un ingrediente', 'error');
    if (!qty || qty <= 0) return showToast('Ingresa una cantidad mayor a 0', 'error');
    if (draftIngs.some((i) => i.id_ingrediente === id)) {
      return showToast('Ese ingrediente ya está en la receta', 'error');
    }
    const found = (ingredientesQuery.data ?? []).find((i) => i.id_ingrediente === id);
    if (!found) return;
    setDraftIngs((prev) => [
      ...prev,
      {
        id_ingrediente: id,
        nombre_ing: found.nombre_ing,
        unidad_medida: found.unidad_medida,
        cantidad_requerida: qty,
      },
    ]);
    setPickIngId('');
    setPickQty('');
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim()) return showToast('El nombre es obligatorio', 'error');
    if (draftIngs.length === 0) return showToast('Agrega al menos un ingrediente', 'error');
    saveMutation.mutate();
  };

  const runTool = async (id: number, type: 'stock' | 'costo') => {
    try {
      const endpoint =
        type === 'stock' ? `/recetas/${id}/verificar-stock` : `/recetas/${id}/simular-costo`;
      const res = await apiFetch<Record<string, unknown>>(endpoint);
      setToolResult({ type, data: res.data ?? {} });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo consultar', 'error');
    }
  };

  const recetas = recetasQuery.data ?? [];
  const detail = detailQuery.data;
  const detailIngs = detail?.RecetaIngredientes ?? detail?.Ingredientes ?? [];

  return (
    <div className="space-y-4 pq-enter">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-[var(--pq-on-surface-muted)]">
          Catálogo de productos, recetas e insumos requeridos por porción.
        </p>
        {puedeGestionarCatalogo && (
          <button
            type="button"
            onClick={() => void openEditor(null)}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 transition shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Nuevo Producto
          </button>
        )}
      </div>

      {recetasQuery.isLoading ? (
        <LoadingCards count={6} />
      ) : recetasQuery.isError ? (
        <ErrorState
          message="No se pudo cargar el catálogo de productos."
          onRetry={() => void recetasQuery.refetch()}
        />
      ) : recetas.length === 0 ? (
        <EmptyState
          icon={CakeSlice}
          title="Catálogo vacío"
          message="Aún no hay productos registrados."
          actionLabel={puedeGestionarCatalogo ? 'Nuevo Producto' : undefined}
          onAction={puedeGestionarCatalogo ? () => void openEditor(null) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {recetas.map((r) => (
            <div
              key={r.id_receta}
              className="pq-card pq-card-interactive rounded-2xl p-4 flex flex-col gap-3"
            >
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[var(--pq-warn-bg)] text-[var(--pq-accent-text)] flex items-center justify-center shrink-0">
                  <CakeSlice className="w-5 h-5" aria-hidden="true" />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="font-display font-bold text-sm text-[var(--pq-on-surface)] truncate">
                    {r.nombre_receta}
                  </h3>
                  <p className="text-xs text-[var(--pq-on-surface-muted)] line-clamp-2 mt-0.5">
                    {r.instrucciones || 'Sin notas de preparación'}
                  </p>
                </div>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-[var(--pq-border)] mt-auto">
                <div className="font-display font-bold text-sm text-[var(--pq-accent-text)]">
                  {r.precio_sugerido != null ? (
                    <MoneyDisplay usd={r.precio_sugerido} />
                  ) : (
                    <span className="text-xs font-normal text-[var(--pq-on-surface-muted)]">
                      Sin precio
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      setToolResult(null);
                      setDetailId(r.id_receta);
                    }}
                    title="Ver detalle y simular"
                    aria-label={`Ver detalle de ${r.nombre_receta}`}
                    className="p-2 rounded-lg text-[var(--pq-accent-text)] hover:bg-[var(--pq-surface-1)]"
                  >
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  </button>
                  {puedeGestionarCatalogo && (
                    <button
                      type="button"
                      onClick={() => void openEditor(r.id_receta)}
                      title="Editar"
                      aria-label={`Editar ${r.nombre_receta}`}
                      className="p-2 rounded-lg text-[var(--pq-accent-text)] hover:bg-[var(--pq-surface-1)]"
                    >
                      <Edit3 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                  {esAdminODev && (
                    confirmDeleteId === r.id_receta ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deleteMutation.isPending}
                          onClick={() => deleteMutation.mutate(r.id_receta)}
                          className="h-7 px-2 rounded-lg bg-[#ba1a1a] text-white text-[11px] font-bold"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-7 px-2 rounded-lg border border-[var(--pq-border)] text-[11px] font-semibold"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(r.id_receta)}
                        title="Eliminar"
                        aria-label={`Eliminar ${r.nombre_receta}`}
                        className="p-2 rounded-lg text-[var(--pq-danger-text)] hover:bg-[var(--pq-error-container)]/40"
                      >
                        <Trash2 className="w-4 h-4" aria-hidden="true" />
                      </button>
                    )
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Drawer Detalle Producto */}
      <Drawer
        open={detailId !== null}
        onClose={() => setDetailId(null)}
        title={detail?.nombre_receta || 'Detalle de Producto'}
        subtitle="Ingredientes requeridos, verificación FIFO y simulación de costo"
      >
        {detailQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : detail ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-[var(--pq-surface-1)] p-3.5 text-xs text-[var(--pq-on-surface-muted)]">
              {detail.instrucciones || 'Sin instrucciones registradas.'}
            </div>

            <div className="space-y-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                Ingredientes requeridos
              </h3>
              {detailIngs.length === 0 ? (
                <p className="text-xs text-[var(--pq-on-surface-muted)]">
                  Sin ingredientes asociados.
                </p>
              ) : (
                detailIngs.map((ri) => (
                  <div
                    key={ri.id_ingrediente}
                    className="rounded-xl bg-[var(--pq-surface-1)] px-3.5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <span className="font-semibold">
                      {ri.Ingrediente?.nombre_ing ||
                        ri.nombre_ing ||
                        `Ingrediente #${ri.id_ingrediente}`}
                    </span>
                    <span className="pq-num font-bold">
                      {parseFloat(String(ri.cantidad_requerida || 0))}{' '}
                      {ri.Ingrediente?.unidad_medida || ri.unidad_medida || ''}
                    </span>
                  </div>
                ))
              )}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void runTool(detail.id_receta, 'stock')}
                className="h-10 rounded-xl bg-[#785900] text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Boxes className="w-4 h-4" aria-hidden="true" />
                Verificar stock
              </button>
              <button
                type="button"
                onClick={() => void runTool(detail.id_receta, 'costo')}
                className="h-10 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Calculator className="w-4 h-4" aria-hidden="true" />
                Simular costo
              </button>
            </div>

            {toolResult && toolResult.type === 'stock' && (
              <div className="rounded-2xl border border-[var(--pq-border)] p-3.5 space-y-2 text-xs">
                <StatusBadge tone={toolResult.data.suficiente ? 'ok' : 'err'}>
                  {toolResult.data.suficiente
                    ? 'Stock suficiente para producir'
                    : 'Stock insuficiente'}
                </StatusBadge>
                {Array.isArray(toolResult.data.detalles) &&
                  (toolResult.data.detalles as Array<Record<string, unknown>>).map((x, idx) => (
                    <div
                      key={idx}
                      className="flex justify-between py-1 border-b border-[var(--pq-border)] last:border-0"
                    >
                      <span className="font-semibold">
                        {String(x.ingrediente || x.nombre_ing || `Ingrediente #${x.id_ingrediente}`)}
                      </span>
                      <span className="pq-num">
                        Req: {String(x.cantidad_requerida ?? x.requerido ?? 0)} · Disp:{' '}
                        {String(x.disponible ?? 0)}
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {toolResult && toolResult.type === 'costo' && (
              <div className="rounded-2xl border border-[var(--pq-border)] p-3.5 space-y-2 text-xs">
                {(['costoProduccion', 'precioMinimoRecomendado', 'precioSugerido'] as const).map(
                  (k) => {
                    const obj = toolResult.data[k] as { USD?: number; Bs?: number } | undefined;
                    if (!obj) return null;
                    const lbl =
                      k === 'costoProduccion'
                        ? 'Costo producción'
                        : k === 'precioMinimoRecomendado'
                          ? 'Mínimo (20%)'
                          : 'Sugerido (35%)';
                    return (
                      <div key={k} className="flex justify-between pq-num">
                        <span className="text-[var(--pq-on-surface-muted)]">{lbl}</span>
                        <span className="font-bold">
                          $ {parseFloat(String(obj.USD ?? 0)).toFixed(2)} ·{' '}
                          {parseFloat(String(obj.Bs ?? 0)).toLocaleString('es-VE', {
                            minimumFractionDigits: 2,
                          })}{' '}
                          Bs.
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
            )}
          </div>
        ) : null}
      </Drawer>

      {/* Modal Crear / Editar Producto */}
      <Modal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingId ? 'Editar Producto' : 'Nuevo Producto'}
        subtitle="Define receta, rendimiento y lista de ingredientes."
        maxWidthClass="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="rec-nombre">
              Nombre del producto *
            </label>
            <input
              id="rec-nombre"
              type="text"
              required
              value={nombre}
              onChange={(e) => setNombre(e.target.value)}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="rec-rend">
                Rendimiento (porciones)
              </label>
              <input
                id="rec-rend"
                type="number"
                step="1"
                min="1"
                value={rendimiento}
                onChange={(e) => setRendimiento(e.target.value)}
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="rec-precio">
                Precio venta USD
              </label>
              <input
                id="rec-precio"
                type="number"
                step="0.01"
                min="0"
                value={precio}
                onChange={(e) => setPrecio(e.target.value)}
                placeholder="0.00"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="rec-inst">
              Notas / Instrucciones
            </label>
            <textarea
              id="rec-inst"
              rows={2}
              value={instrucciones}
              onChange={(e) => setInstrucciones(e.target.value)}
              className="w-full rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] p-3 text-sm"
            />
          </div>

          <div className="space-y-2 pt-2 border-t border-[var(--pq-border)]">
            <div className="text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
              Ingredientes de la receta
            </div>
            <div className="flex gap-2">
              <select
                value={pickIngId}
                onChange={(e) => setPickIngId(e.target.value)}
                aria-label="Seleccionar ingrediente"
                className="flex-1 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
              >
                <option value="">Selecciona ingrediente...</option>
                {(ingredientesQuery.data ?? []).map((i) => (
                  <option key={i.id_ingrediente} value={i.id_ingrediente}>
                    {i.nombre_ing} ({i.unidad_medida})
                  </option>
                ))}
              </select>
              <input
                type="number"
                step="0.01"
                min="0.01"
                value={pickQty}
                onChange={(e) => setPickQty(e.target.value)}
                placeholder="Cant."
                aria-label="Cantidad requerida"
                className="pq-num w-24 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
              />
              <button
                type="button"
                onClick={addDraftIng}
                className="h-9 px-3 rounded-lg bg-[#785900] text-white text-xs font-bold"
              >
                Añadir
              </button>
            </div>

            {draftIngs.length === 0 ? (
              <p className="text-xs text-[var(--pq-on-surface-muted)]">
                Aún no has añadido ingredientes.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                {draftIngs.map((d) => (
                  <div
                    key={d.id_ingrediente}
                    className="flex items-center justify-between rounded-lg bg-[var(--pq-surface-1)] px-3 py-2 text-xs"
                  >
                    <span>
                      <strong>{d.nombre_ing}</strong> ·{' '}
                      <span className="pq-num">
                        {d.cantidad_requerida} {d.unidad_medida}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftIngs((prev) =>
                          prev.filter((i) => i.id_ingrediente !== d.id_ingrediente),
                        )
                      }
                      aria-label={`Quitar ${d.nombre_ing}`}
                      className="text-[var(--pq-danger-text)] p-1"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60"
            >
              {saveMutation.isPending ? 'Guardando...' : 'Guardar Producto'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
