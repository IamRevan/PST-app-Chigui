import { useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { compraDetalleItemSchema, type CompraDetalleItemInput } from '@panqueo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShoppingCart, Plus, Check, CheckCircle2, X } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { Ingrediente, ListaCompra } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { FieldError } from '../components/ui/FieldError';
import { Modal } from '../components/ui/Modal';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

interface DraftCompraItem {
  id_ingrediente: number;
  nombre_ing: string;
  unidad_medida: string;
  cantidad_sugerida: number;
  precio_estimado_unitario: number;
  comprado: boolean;
  cantidad_comprada: number;
}

export function ComprasPage() {
  const { esAdminODev } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [modalOpen, setModalOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [items, setItems] = useState<DraftCompraItem[]>([]);
  const [confirmCompleteId, setConfirmCompleteId] = useState<number | null>(null);

  const itemForm = useForm<CompraDetalleItemInput>({
    resolver: zodResolver(compraDetalleItemSchema) as Resolver<CompraDetalleItemInput>,
    defaultValues: {
      id_ingrediente: 0,
      cantidad_sugerida: '' as unknown as number,
      precio_estimado_unitario: '' as unknown as number | null,
    },
  });

  const listasQuery = useQuery({
    queryKey: ['compras-listas'],
    queryFn: async () => {
      const res = await apiFetch<{ listas?: ListaCompra[]; items?: ListaCompra[] } | ListaCompra[]>(
        '/compras/listas?limit=30',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.listas ?? res.data?.items ?? [];
    },
  });

  const ingredientesQuery = useQuery({
    queryKey: ['ingredientes'],
    enabled: modalOpen,
    queryFn: async () => {
      const res = await apiFetch<{ ingredientes?: Ingrediente[] } | Ingrediente[]>(
        '/inventario/ingredientes?limit=100',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.ingredientes ?? [];
    },
  });

  const saveDraftMutation = useMutation({
    mutationFn: async (completeAfter: boolean) => {
      const detalles = items.map((i) => ({
        id_ingrediente: i.id_ingrediente,
        cantidad_sugerida: i.cantidad_sugerida,
        cantidad_comprada: i.comprado ? i.cantidad_comprada || i.cantidad_sugerida : 0,
        precio_estimado_unitario: i.precio_estimado_unitario || null,
      }));
      let listaId = editingId;
      if (listaId) {
        await apiFetch(`/compras/listas/${listaId}`, {
          method: 'PATCH',
          body: JSON.stringify({ estado_lista: 'Borrador', detalles }),
        });
      } else {
        const res = await apiFetch<ListaCompra>('/compras/listas', {
          method: 'POST',
          body: JSON.stringify({ estado_lista: 'Borrador', detalles }),
        });
        listaId = res.data?.id_lista ?? null;
      }
      if (completeAfter && listaId) {
        await apiFetch(`/compras/listas/${listaId}/completar`, {
          method: 'PATCH',
          body: JSON.stringify({}),
        });
      }
      return completeAfter;
    },
    onSuccess: (completed) => {
      showToast(
        completed ? 'Compra completada y lotes creados en inventario' : 'Lista guardada como borrador',
        'success',
      );
      setModalOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['compras-listas'] });
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'Error al procesar la lista', 'error');
    },
  });

  const completeDirectMutation = useMutation({
    mutationFn: async (id: number) =>
      apiFetch(`/compras/listas/${id}/completar`, {
        method: 'PATCH',
        body: JSON.stringify({}),
      }),
    onSuccess: (_, id) => {
      showToast(`Lista #${id} completada · lotes ingresados`, 'success');
      setConfirmCompleteId(null);
      void queryClient.invalidateQueries({ queryKey: ['compras-listas'] });
      void queryClient.invalidateQueries({ queryKey: ['ingredientes'] });
      void queryClient.invalidateQueries({ queryKey: ['alertas'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo completar la lista', 'error');
    },
  });

  const openEditor = (lista: ListaCompra | null = null) => {
    itemForm.reset({
      id_ingrediente: 0,
      cantidad_sugerida: '' as unknown as number,
      precio_estimado_unitario: '' as unknown as number | null,
    });
    if (lista) {
      setEditingId(lista.id_lista);
      setItems(
        (lista.DetalleListaCompras ?? []).map((d) => ({
          id_ingrediente: d.id_ingrediente,
          nombre_ing: d.Ingrediente?.nombre_ing || `Ingrediente #${d.id_ingrediente}`,
          unidad_medida: d.Ingrediente?.unidad_medida || '',
          cantidad_sugerida: parseFloat(String(d.cantidad_sugerida || 0)),
          precio_estimado_unitario: parseFloat(String(d.precio_estimado_unitario || 0)),
          comprado: parseFloat(String(d.cantidad_comprada || 0)) > 0,
          cantidad_comprada: parseFloat(String(d.cantidad_comprada || 0)),
        })),
      );
    } else {
      setEditingId(null);
      setItems([]);
    }
    setModalOpen(true);
  };

  const addItem = itemForm.handleSubmit((data) => {
    const id = data.id_ingrediente;
    const qty = data.cantidad_sugerida;
    const price = data.precio_estimado_unitario ?? 0;
    if (items.some((i) => i.id_ingrediente === id)) {
      itemForm.setError('id_ingrediente', { message: 'Ese ingrediente ya está en la lista' });
      return showToast('Ese ingrediente ya está en la lista', 'error');
    }
    const ing = (ingredientesQuery.data ?? []).find((i) => i.id_ingrediente === id);
    if (!ing) return;
    setItems((prev) => [
      ...prev,
      {
        id_ingrediente: id,
        nombre_ing: ing.nombre_ing,
        unidad_medida: ing.unidad_medida,
        cantidad_sugerida: qty,
        precio_estimado_unitario: price,
        comprado: false,
        cantidad_comprada: 0,
      },
    ]);
    itemForm.reset({
      id_ingrediente: 0,
      cantidad_sugerida: '' as unknown as number,
      precio_estimado_unitario: '' as unknown as number | null,
    });
  });

  const listas = listasQuery.data ?? [];
  const totalEst = items.reduce(
    (s, i) => s + i.cantidad_sugerida * i.precio_estimado_unitario,
    0,
  );

  return (
    <div className="space-y-4 pq-enter">
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-[var(--pq-on-surface-muted)]">
          Planifica compras de insumos e ingrésalos automáticamente como lotes FEFO al completar.
        </p>
        {esAdminODev && (
          <button
            type="button"
            onClick={() => openEditor(null)}
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 transition shrink-0"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Nueva Lista
          </button>
        )}
      </div>

      {listasQuery.isLoading ? (
        <LoadingCards count={4} />
      ) : listasQuery.isError ? (
        <ErrorState
          message="No se pudieron cargar las listas de compra."
          onRetry={() => void listasQuery.refetch()}
        />
      ) : listas.length === 0 ? (
        <EmptyState
          icon={ShoppingCart}
          title="Sin listas de compra"
          message="No hay listas de compra registradas."
          actionLabel={esAdminODev ? 'Nueva Lista' : undefined}
          onAction={esAdminODev ? () => openEditor(null) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {listas.map((l) => {
            const detalles = l.DetalleListaCompras ?? [];
            const completada = l.estado_lista === 'Completada';
            return (
              <div
                key={l.id_lista}
                className="pq-card rounded-2xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="pq-num font-display font-bold text-sm">
                      Lista #{l.id_lista}
                    </h3>
                    <p className="pq-num text-xs text-[var(--pq-on-surface-muted)]">
                      {detalles.length} {detalles.length === 1 ? 'ítem' : 'ítems'}
                    </p>
                  </div>
                  <StatusBadge tone={completada ? 'ok' : 'warn'}>{l.estado_lista}</StatusBadge>
                </div>

                <div className="space-y-1.5 text-xs">
                  {detalles.map((d, idx) => (
                    <div
                      key={d.id_detalle_lista ?? idx}
                      className="flex justify-between gap-2 rounded-lg bg-[var(--pq-surface-1)] px-2.5 py-1.5"
                    >
                      <span className="truncate font-medium">
                        {d.Ingrediente?.nombre_ing || `Ingrediente #${d.id_ingrediente}`}
                      </span>
                      <span className="pq-num text-[var(--pq-on-surface-muted)] shrink-0">
                        sug. {parseFloat(String(d.cantidad_sugerida || 0))}
                        {parseFloat(String(d.cantidad_comprada || 0)) > 0 &&
                          ` · comp. ${parseFloat(String(d.cantidad_comprada))}`}
                      </span>
                    </div>
                  ))}
                </div>

                {!completada && esAdminODev && (
                  <div className="flex gap-2 pt-2 border-t border-[var(--pq-border)] mt-auto">
                    {confirmCompleteId === l.id_lista ? (
                      <>
                        <button
                          type="button"
                          disabled={completeDirectMutation.isPending}
                          onClick={() => completeDirectMutation.mutate(l.id_lista)}
                          className="flex-1 h-9 rounded-xl bg-[#785900] text-white text-xs font-bold hover:brightness-110"
                        >
                          {completeDirectMutation.isPending ? 'Procesando...' : 'Confirmar lotes'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmCompleteId(null)}
                          className="h-9 px-3 rounded-xl border border-[var(--pq-border)] text-xs font-bold"
                        >
                          No
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditor(l)}
                          className="flex-1 h-9 rounded-xl border border-[var(--pq-border)] text-xs font-bold hover:bg-[var(--pq-surface-1)]"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          disabled={completeDirectMutation.isPending}
                          onClick={() => setConfirmCompleteId(l.id_lista)}
                          className="flex-1 h-9 rounded-xl bg-[#785900] text-white text-xs font-bold hover:brightness-110"
                        >
                          Completar
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Editor Lista de Compra */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingId ? `Editar Lista #${editingId}` : 'Nueva Lista de Compra'}
        subtitle="Marca los ítems comprados y finaliza para crear los lotes en inventario."
        maxWidthClass="max-w-xl"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-[var(--pq-surface-1)] p-2.5">
              <div className="pq-num font-display font-bold text-base">
                {items.filter((i) => !i.comprado).length}
              </div>
              <div className="text-[11px] text-[var(--pq-on-surface-muted)]">Pendientes</div>
            </div>
            <div className="rounded-xl bg-[var(--pq-surface-1)] p-2.5">
              <div className="pq-num font-display font-bold text-base text-[var(--pq-success-text)]">
                {items.filter((i) => i.comprado).length}
              </div>
              <div className="text-[11px] text-[var(--pq-on-surface-muted)]">Comprados</div>
            </div>
            <div className="rounded-xl bg-[var(--pq-surface-1)] p-2.5">
              <div className="font-display font-bold text-sm">
                <MoneyDisplay usd={totalEst} />
              </div>
              <div className="text-[11px] text-[var(--pq-on-surface-muted)]">Total est.</div>
            </div>
          </div>

          <form onSubmit={addItem} noValidate className="space-y-1.5">
            <div className="flex flex-wrap gap-2">
              <select
                aria-label="Seleccionar ingrediente"
                aria-invalid={Boolean(itemForm.formState.errors.id_ingrediente)}
                aria-describedby={itemForm.formState.errors.id_ingrediente ? 'compra-ing-err' : undefined}
                {...itemForm.register('id_ingrediente')}
                className="flex-1 min-w-[160px] h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs"
              >
                <option value="0">Ingrediente...</option>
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
                aria-label="Cantidad sugerida"
                aria-invalid={Boolean(itemForm.formState.errors.cantidad_sugerida)}
                aria-describedby={itemForm.formState.errors.cantidad_sugerida ? 'compra-qty-err' : undefined}
                {...itemForm.register('cantidad_sugerida')}
                placeholder="Cant."
                className="pq-num w-20 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-xs"
              />
              <input
                type="number"
                step="0.01"
                min="0"
                aria-label="Precio estimado unitario"
                aria-invalid={Boolean(itemForm.formState.errors.precio_estimado_unitario)}
                aria-describedby={itemForm.formState.errors.precio_estimado_unitario ? 'compra-price-err' : undefined}
                {...itemForm.register('precio_estimado_unitario')}
                placeholder="$ Est."
                className="pq-num w-20 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2 text-xs"
              />
              <button
                type="submit"
                className="h-9 px-3 rounded-lg bg-[#785900] text-white text-xs font-bold"
              >
                Agregar
              </button>
            </div>
            <FieldError id="compra-ing-err" message={itemForm.formState.errors.id_ingrediente?.message} />
            <FieldError id="compra-qty-err" message={itemForm.formState.errors.cantidad_sugerida?.message} />
            <FieldError id="compra-price-err" message={itemForm.formState.errors.precio_estimado_unitario?.message} />
          </form>

          <div className="space-y-2 max-h-52 overflow-y-auto">
            {items.length === 0 ? (
              <p className="text-xs text-[var(--pq-on-surface-muted)]">
                Aún no has añadido ítems a esta lista.
              </p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id_ingrediente}
                  className="flex items-center gap-2.5 rounded-xl bg-[var(--pq-surface-1)] p-2.5 text-xs"
                >
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) =>
                        prev.map((i) =>
                          i.id_ingrediente === item.id_ingrediente
                            ? {
                                ...i,
                                comprado: !i.comprado,
                                cantidad_comprada: !i.comprado ? i.cantidad_sugerida : 0,
                              }
                            : i,
                        ),
                      )
                    }
                    aria-pressed={item.comprado}
                    aria-label={`Marcar ${item.nombre_ing} como comprado`}
                    className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 ${
                      item.comprado
                        ? 'bg-emerald-500 border-emerald-500 text-white'
                        : 'border-[var(--pq-border-strong)]'
                    }`}
                  >
                    {item.comprado && <Check className="w-4 h-4" aria-hidden="true" />}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className={`font-semibold truncate ${item.comprado ? 'line-through opacity-70' : ''}`}>
                      {item.nombre_ing}
                    </div>
                    <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)]">
                      {item.cantidad_sugerida} {item.unidad_medida}
                      {item.precio_estimado_unitario > 0 && ` · $${item.precio_estimado_unitario.toFixed(2)}`}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.filter((i) => i.id_ingrediente !== item.id_ingrediente))
                    }
                    aria-label={`Quitar ${item.nombre_ing}`}
                    className="p-1 text-[var(--pq-danger-text)]"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              ))
            )}
          </div>

          <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-[var(--pq-border)]">
            <button
              type="button"
              disabled={saveDraftMutation.isPending || items.length === 0}
              onClick={() => saveDraftMutation.mutate(false)}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-xs font-bold disabled:opacity-50"
            >
              Guardar Borrador
            </button>
            <button
              type="button"
              disabled={
                saveDraftMutation.isPending ||
                items.length === 0 ||
                !items.some((i) => i.comprado)
              }
              onClick={() => saveDraftMutation.mutate(true)}
              className="h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
              Finalizar y Crear Lotes
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
