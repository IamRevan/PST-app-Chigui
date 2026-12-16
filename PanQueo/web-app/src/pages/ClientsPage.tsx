import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  clienteCreateSchema,
  clienteUpdateSchema,
  type ClienteCreateInput,
  type ClienteUpdateInput,
} from '@panqueo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Search,
  UserPlus,
  Phone,
  MapPin,
  BadgeCheck,
  ArrowRight,
  Users,
  Edit3,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { Cliente, Pedido } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Drawer } from '../components/ui/Drawer';
import { FieldError } from '../components/ui/FieldError';
import { Modal } from '../components/ui/Modal';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

export function ClientsPage() {
  const { esAdminODev } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState('');
  const [selectedClientId, setSelectedClientId] = useState<number | null>(null);
  const [newModalOpen, setNewModalOpen] = useState(false);

  const [editOpen, setEditOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const newForm = useForm<ClienteCreateInput>({
    resolver: zodResolver(clienteCreateSchema),
    defaultValues: { nombre: '', apellido: '', cedula: '', telefono: '', direccion: '' },
  });

  const editForm = useForm<ClienteUpdateInput>({
    resolver: zodResolver(clienteUpdateSchema),
    defaultValues: { nombre: '', apellido: '', cedula: '', telefono: '', direccion: '' },
  });

  const clientsQuery = useQuery({
    queryKey: ['clientes'],
    queryFn: async () => {
      const res = await apiFetch<{ clientes?: Cliente[] } | Cliente[]>('/clientes?limit=100');
      if (Array.isArray(res.data)) return res.data;
      return res.data?.clientes ?? [];
    },
  });

  const detailQuery = useQuery({
    queryKey: ['cliente-historial', selectedClientId],
    enabled: selectedClientId !== null,
    queryFn: async () => {
      const [cliRes, histRes] = await Promise.all([
        apiFetch<Cliente>(`/clientes/${selectedClientId}`),
        apiFetch<Pedido[]>(`/clientes/${selectedClientId}/historial`),
      ]);
      return {
        cliente: cliRes.data,
        pedidos: Array.isArray(histRes.data) ? histRes.data : [],
      };
    },
  });

  const updateClientMutation = useMutation({
    mutationFn: async ({ id, data }: { id: number; data: ClienteUpdateInput }) =>
      apiFetch<Cliente>(`/clientes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nombre: data.nombre?.trim(),
          apellido: data.apellido?.trim() || null,
          cedula: data.cedula?.trim(),
          telefono: data.telefono?.trim() || null,
          direccion: data.direccion?.trim() || null,
        }),
      }),
    onSuccess: () => {
      showToast('Cliente actualizado', 'success');
      setEditOpen(false);
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
      void queryClient.invalidateQueries({ queryKey: ['cliente-historial', selectedClientId] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo actualizar el cliente', 'error');
    },
  });

  const deleteClientMutation = useMutation({
    mutationFn: async (id: number) => apiFetch(`/clientes/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      showToast('Cliente eliminado', 'success');
      setSelectedClientId(null);
      setConfirmDelete(false);
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo eliminar el cliente', 'error');
    },
  });

  const createClientMutation = useMutation({
    mutationFn: async (data: ClienteCreateInput) => {
      const res = await apiFetch<Cliente>('/clientes', {
        method: 'POST',
        body: JSON.stringify({
          nombre: data.nombre.trim(),
          apellido: data.apellido?.trim() || null,
          cedula: data.cedula.trim(),
          telefono: data.telefono?.trim() || null,
          direccion: data.direccion?.trim() || null,
        }),
      });
      return res.data;
    },
    onSuccess: () => {
      showToast('Cliente registrado correctamente', 'success');
      setNewModalOpen(false);
      newForm.reset();
      setFormError(null);
      void queryClient.invalidateQueries({ queryKey: ['clientes'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'No se pudo registrar el cliente';
      setFormError(msg);
      showToast(msg, 'error');
    },
  });

  const filteredClients = useMemo(() => {
    const list = clientsQuery.data ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter((c) => {
      const full = `${c.nombre || ''} ${c.apellido || ''}`.toLowerCase();
      return (
        full.includes(q) ||
        (c.cedula || '').toLowerCase().includes(q) ||
        (c.telefono || '').toLowerCase().includes(q)
      );
    });
  }, [clientsQuery.data, search]);

  const onSubmitNew = newForm.handleSubmit((data) => {
    setFormError(null);
    createClientMutation.mutate(data);
  });

  const historyStats = useMemo(() => {
    const pedidos = detailQuery.data?.pedidos ?? [];
    const totalGastado = pedidos.reduce(
      (sum, p) => sum + (parseFloat(String(p.costo_total || 0)) || 0),
      0,
    );
    const counts = new Map<string, number>();
    for (const p of pedidos) {
      for (const d of p.DetallePedidos ?? []) {
        const nom = d.Receta?.nombre_receta;
        if (nom) {
          counts.set(nom, (counts.get(nom) || 0) + (parseFloat(String(d.cantidad || 1)) || 1));
        }
      }
    }
    const favorito = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] || '—';
    return { totalGastado, favorito, count: pedidos.length };
  }, [detailQuery.data]);

  return (
    <div className="space-y-4 pq-enter">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar cliente por nombre, cédula o teléfono..."
            aria-label="Buscar clientes"
            className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] pl-10 pr-3.5 text-sm text-[var(--pq-on-surface)]"
          />
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setNewModalOpen(true);
          }}
          className="inline-flex items-center justify-center gap-1.5 h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm shadow-sm hover:brightness-95 transition shrink-0"
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          Nuevo Cliente
        </button>
      </div>

      {/* Grid de Clientes */}
      {clientsQuery.isLoading ? (
        <LoadingCards count={6} />
      ) : clientsQuery.isError ? (
        <ErrorState
          message="No se pudo cargar el directorio de clientes."
          onRetry={() => void clientsQuery.refetch()}
        />
      ) : filteredClients.length === 0 ? (
        <EmptyState
          icon={Users}
          title="Sin clientes"
          message={
            search
              ? 'No hay clientes que coincidan con tu búsqueda.'
              : 'Registra tu primer cliente para empezar a gestionar pedidos.'
          }
          actionLabel={!search ? 'Nuevo Cliente' : undefined}
          onAction={!search ? () => setNewModalOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
          {filteredClients.map((c) => {
            const fullName = `${c.nombre || ''} ${c.apellido || ''}`.trim();
            const initial = fullName.charAt(0).toUpperCase() || 'C';
            return (
              <div
                key={c.id_cliente}
                className="pq-card pq-card-interactive rounded-2xl p-4 flex flex-col gap-3"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-full bg-[#ffc107] text-[#261a00] font-display font-bold text-base flex items-center justify-center shrink-0">
                    {initial}
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="font-display font-bold text-sm text-[var(--pq-on-surface)] truncate">
                      {fullName}
                    </h3>
                    <p className="pq-num text-xs text-[var(--pq-on-surface-muted)] flex items-center gap-1 mt-0.5">
                      <Phone className="w-3.5 h-3.5" aria-hidden="true" />
                      {c.telefono || 'Sin teléfono'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[var(--pq-border)]">
                  {c.cedula ? (
                    <StatusBadge tone="warn">C.I. {c.cedula}</StatusBadge>
                  ) : (
                    <span className="text-xs text-[var(--pq-on-surface-muted)]">Sin cédula</span>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpen(false);
                      setConfirmDelete(false);
                      setSelectedClientId(c.id_cliente);
                    }}
                    className="text-xs font-bold text-[var(--pq-accent-text)] inline-flex items-center gap-1 hover:underline"
                  >
                    Historial <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Drawer Historial Cliente */}
      <Drawer
        open={selectedClientId !== null}
        onClose={() => {
          setSelectedClientId(null);
          setEditOpen(false);
          setConfirmDelete(false);
        }}
        title={
          detailQuery.data?.cliente
            ? `${detailQuery.data.cliente.nombre || ''} ${detailQuery.data.cliente.apellido || ''}`.trim()
            : 'Historial del Cliente'
        }
        subtitle="Resumen de compras y pedidos asociados"
      >
        {detailQuery.isLoading ? (
          <LoadingCards count={2} />
        ) : detailQuery.isError ? (
          <ErrorState
            message="No se pudo cargar el historial del cliente."
            onRetry={() => void detailQuery.refetch()}
          />
        ) : detailQuery.data?.cliente ? (
          <div className="space-y-4">
            <div className="rounded-2xl bg-[var(--pq-surface-1)] p-4 space-y-2 text-xs text-[var(--pq-on-surface-muted)]">
              <div className="flex items-center gap-2">
                <BadgeCheck className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
                <span className="pq-num font-semibold text-[var(--pq-on-surface)]">
                  C.I. {detailQuery.data.cliente.cedula || '—'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <Phone className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
                <span className="pq-num">{detailQuery.data.cliente.telefono || 'Sin teléfono'}</span>
              </div>
              <div className="flex items-center gap-2">
                <MapPin className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
                <span>{detailQuery.data.cliente.direccion || 'Sin dirección registrada'}</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--pq-border)]">
                <button
                  type="button"
                  onClick={() => {
                    const cli = detailQuery.data?.cliente;
                    if (!editOpen && cli) {
                      editForm.reset({
                        nombre: cli.nombre || '',
                        apellido: cli.apellido || '',
                        cedula: cli.cedula || '',
                        telefono: cli.telefono || '',
                        direccion: cli.direccion || '',
                      });
                    }
                    setConfirmDelete(false);
                    setEditOpen((v) => !v);
                  }}
                  className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] text-[var(--pq-accent-text)] font-bold hover:border-[var(--pq-border-strong)]"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                  {editOpen ? 'Cancelar edición' : 'Editar datos'}
                </button>
                {esAdminODev && !confirmDelete && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditOpen(false);
                      setConfirmDelete(true);
                    }}
                    className="inline-flex items-center gap-1 h-8 px-3 rounded-lg border border-[var(--pq-danger-text)]/30 text-[var(--pq-danger-text)] font-bold hover:bg-[var(--pq-error-container)]/35"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    Eliminar
                  </button>
                )}
              </div>

              {editOpen && (
                <form
                  onSubmit={editForm.handleSubmit((data) => {
                    updateClientMutation.mutate({ id: detailQuery.data!.cliente!.id_cliente, data });
                  })}
                  noValidate
                  className="space-y-2 pt-2 border-t border-[var(--pq-border)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <input
                        type="text"
                        placeholder="Nombre *"
                        aria-label="Editar nombre"
                        aria-invalid={Boolean(editForm.formState.errors.nombre)}
                        aria-describedby={editForm.formState.errors.nombre ? 'edit-cli-nombre-err' : undefined}
                        {...editForm.register('nombre')}
                        className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                      />
                      <FieldError id="edit-cli-nombre-err" message={editForm.formState.errors.nombre?.message} />
                    </div>
                    <div>
                      <input
                        type="text"
                        placeholder="Apellido"
                        aria-label="Editar apellido"
                        aria-invalid={Boolean(editForm.formState.errors.apellido)}
                        aria-describedby={editForm.formState.errors.apellido ? 'edit-cli-apellido-err' : undefined}
                        {...editForm.register('apellido')}
                        className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                      />
                      <FieldError id="edit-cli-apellido-err" message={editForm.formState.errors.apellido?.message} />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <input
                        type="text"
                        placeholder="Cédula *"
                        aria-label="Editar cédula"
                        aria-invalid={Boolean(editForm.formState.errors.cedula)}
                        aria-describedby={editForm.formState.errors.cedula ? 'edit-cli-cedula-err' : undefined}
                        {...editForm.register('cedula')}
                        className="pq-num w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                      />
                      <FieldError id="edit-cli-cedula-err" message={editForm.formState.errors.cedula?.message} />
                    </div>
                    <div>
                      <input
                        type="tel"
                        placeholder="Teléfono"
                        aria-label="Editar teléfono"
                        aria-invalid={Boolean(editForm.formState.errors.telefono)}
                        aria-describedby={editForm.formState.errors.telefono ? 'edit-cli-tel-err' : undefined}
                        {...editForm.register('telefono')}
                        className="pq-num w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                      />
                      <FieldError id="edit-cli-tel-err" message={editForm.formState.errors.telefono?.message} />
                    </div>
                  </div>
                  <div>
                    <input
                      type="text"
                      placeholder="Dirección"
                      aria-label="Editar dirección"
                      aria-invalid={Boolean(editForm.formState.errors.direccion)}
                      aria-describedby={editForm.formState.errors.direccion ? 'edit-cli-dir-err' : undefined}
                      {...editForm.register('direccion')}
                      className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                    />
                    <FieldError id="edit-cli-dir-err" message={editForm.formState.errors.direccion?.message} />
                  </div>
                  <button
                    type="submit"
                    disabled={updateClientMutation.isPending}
                    className="h-9 px-4 rounded-lg bg-[#ffc107] text-[#261a00] font-bold text-xs hover:brightness-95 disabled:opacity-60"
                  >
                    {updateClientMutation.isPending ? 'Guardando...' : 'Guardar cambios'}
                  </button>
                </form>
              )}

              {confirmDelete && (
                <div className="rounded-xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)]/40 p-3 space-y-2">
                  <div className="font-bold text-[var(--pq-danger-text)]">
                    ¿Eliminar este cliente permanentemente?
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={deleteClientMutation.isPending}
                      onClick={() => deleteClientMutation.mutate(detailQuery.data.cliente!.id_cliente)}
                      className="h-8 px-3 rounded-lg bg-[#ba1a1a] text-white font-bold"
                    >
                      {deleteClientMutation.isPending ? 'Eliminando...' : 'Confirmar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="h-8 px-3 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] font-semibold"
                    >
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-3">
                <div className="text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)]">
                  Pedidos
                </div>
                <div className="pq-num font-display font-bold text-lg text-[var(--pq-accent-text)] mt-0.5">
                  {historyStats.count}
                </div>
              </div>
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-3">
                <div className="text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)]">
                  Total gastado
                </div>
                <div className="font-display font-bold text-sm text-[var(--pq-on-surface)] mt-0.5">
                  <MoneyDisplay usd={historyStats.totalGastado} />
                </div>
              </div>
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-3">
                <div className="text-[11px] font-bold uppercase text-[var(--pq-on-surface-muted)]">
                  Favorito
                </div>
                <div className="font-semibold text-xs text-[var(--pq-on-surface)] truncate mt-1">
                  {historyStats.favorito}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <h3 className="font-display font-bold text-sm">Pedidos del cliente</h3>
              {detailQuery.data.pedidos.length === 0 ? (
                <p className="text-xs text-[var(--pq-on-surface-muted)]">
                  Este cliente aún no tiene pedidos registrados.
                </p>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-[var(--pq-border)]">
                  <table className="pq-num w-full text-left text-xs">
                    <thead className="bg-[var(--pq-surface-1)] text-[var(--pq-on-surface-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-bold">#</th>
                        <th className="px-3 py-2 font-bold">Fecha</th>
                        <th className="px-3 py-2 font-bold">Total</th>
                        <th className="px-3 py-2 font-bold text-right">Estado</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--pq-border)]">
                      {detailQuery.data.pedidos.map((p) => (
                        <tr key={p.id_pedido}>
                          <td className="px-3 py-2 font-bold text-[var(--pq-accent-text)]">
                            #{p.id_pedido}
                          </td>
                          <td className="px-3 py-2">
                            {p.fecha_pedido
                              ? new Date(p.fecha_pedido).toLocaleDateString('es-VE')
                              : '—'}
                          </td>
                          <td className="px-3 py-2 font-semibold">
                            <MoneyDisplay usd={p.costo_total} />
                          </td>
                          <td className="px-3 py-2 text-right">
                            <StatusBadge>{p.estado_entrega}</StatusBadge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        ) : null}
      </Drawer>

      {/* Modal Nuevo Cliente */}
      <Modal
        open={newModalOpen}
        onClose={() => setNewModalOpen(false)}
        title="Nuevo Cliente"
        subtitle="Registra un cliente para asociarle pedidos y pagos."
      >
        <form onSubmit={onSubmitNew} noValidate className="space-y-3.5">
          {formError && (
            <div role="alert" className="rounded-xl bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)] px-3 py-2 text-xs font-semibold">
              {formError}
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-nombre">
                Nombre *
              </label>
              <input
                id="cli-nombre"
                type="text"
                aria-invalid={Boolean(newForm.formState.errors.nombre)}
                aria-describedby={newForm.formState.errors.nombre ? 'cli-nombre-err' : undefined}
                {...newForm.register('nombre')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="cli-nombre-err" message={newForm.formState.errors.nombre?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-apellido">
                Apellido
              </label>
              <input
                id="cli-apellido"
                type="text"
                aria-invalid={Boolean(newForm.formState.errors.apellido)}
                aria-describedby={newForm.formState.errors.apellido ? 'cli-apellido-err' : undefined}
                {...newForm.register('apellido')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="cli-apellido-err" message={newForm.formState.errors.apellido?.message} />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-cedula">
                Cédula / RIF *
              </label>
              <input
                id="cli-cedula"
                type="text"
                aria-invalid={Boolean(newForm.formState.errors.cedula)}
                aria-describedby={newForm.formState.errors.cedula ? 'cli-cedula-err' : undefined}
                {...newForm.register('cedula')}
                placeholder="V-12345678"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="cli-cedula-err" message={newForm.formState.errors.cedula?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-telefono">
                Teléfono
              </label>
              <input
                id="cli-telefono"
                type="tel"
                aria-invalid={Boolean(newForm.formState.errors.telefono)}
                aria-describedby={newForm.formState.errors.telefono ? 'cli-telefono-err' : undefined}
                {...newForm.register('telefono')}
                placeholder="0414-1234567"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="cli-telefono-err" message={newForm.formState.errors.telefono?.message} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-direccion">
              Dirección
            </label>
            <input
              id="cli-direccion"
              type="text"
              aria-invalid={Boolean(newForm.formState.errors.direccion)}
              aria-describedby={newForm.formState.errors.direccion ? 'cli-direccion-err' : undefined}
              {...newForm.register('direccion')}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="cli-direccion-err" message={newForm.formState.errors.direccion?.message} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setNewModalOpen(false)}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createClientMutation.isPending}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60"
            >
              {createClientMutation.isPending ? 'Guardando...' : 'Guardar Cliente'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
