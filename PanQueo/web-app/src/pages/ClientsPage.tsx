import React, { useMemo, useState } from 'react';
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
  const [editNombre, setEditNombre] = useState('');
  const [editApellido, setEditApellido] = useState('');
  const [editCedula, setEditCedula] = useState('');
  const [editTelefono, setEditTelefono] = useState('');
  const [editDireccion, setEditDireccion] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [nombre, setNombre] = useState('');
  const [apellido, setApellido] = useState('');
  const [cedula, setCedula] = useState('');
  const [telefono, setTelefono] = useState('');
  const [direccion, setDireccion] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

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
    mutationFn: async (id: number) =>
      apiFetch<Cliente>(`/clientes/${id}`, {
        method: 'PUT',
        body: JSON.stringify({
          nombre: editNombre.trim(),
          apellido: editApellido.trim(),
          cedula: editCedula.trim(),
          telefono: editTelefono.trim() || null,
          direccion: editDireccion.trim() || null,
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
    mutationFn: async () => {
      const res = await apiFetch<Cliente>('/clientes', {
        method: 'POST',
        body: JSON.stringify({
          nombre: nombre.trim(),
          apellido: apellido.trim(),
          cedula: cedula.trim(),
          telefono: telefono.trim() || null,
          direccion: direccion.trim() || null,
        }),
      });
      return res.data;
    },
    onSuccess: () => {
      showToast('Cliente registrado correctamente', 'success');
      setNewModalOpen(false);
      setNombre('');
      setApellido('');
      setCedula('');
      setTelefono('');
      setDireccion('');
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

  const handleSubmitNew = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nombre.trim() || !apellido.trim() || !cedula.trim()) {
      setFormError('Nombre, apellido y cédula son obligatorios.');
      return;
    }
    setFormError(null);
    createClientMutation.mutate();
  };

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
                      setEditNombre(cli.nombre || '');
                      setEditApellido(cli.apellido || '');
                      setEditCedula(cli.cedula || '');
                      setEditTelefono(cli.telefono || '');
                      setEditDireccion(cli.direccion || '');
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
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!editNombre.trim() || !editApellido.trim() || !editCedula.trim()) {
                      return showToast('Nombre, apellido y cédula son obligatorios', 'error');
                    }
                    updateClientMutation.mutate(detailQuery.data.cliente!.id_cliente);
                  }}
                  className="space-y-2 pt-2 border-t border-[var(--pq-border)]"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={editNombre}
                      onChange={(e) => setEditNombre(e.target.value)}
                      placeholder="Nombre *"
                      aria-label="Editar nombre"
                      className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                    />
                    <input
                      type="text"
                      required
                      value={editApellido}
                      onChange={(e) => setEditApellido(e.target.value)}
                      placeholder="Apellido *"
                      aria-label="Editar apellido"
                      className="h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      value={editCedula}
                      onChange={(e) => setEditCedula(e.target.value)}
                      placeholder="Cédula *"
                      aria-label="Editar cédula"
                      className="pq-num h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                    />
                    <input
                      type="tel"
                      value={editTelefono}
                      onChange={(e) => setEditTelefono(e.target.value)}
                      placeholder="Teléfono"
                      aria-label="Editar teléfono"
                      className="pq-num h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                    />
                  </div>
                  <input
                    type="text"
                    value={editDireccion}
                    onChange={(e) => setEditDireccion(e.target.value)}
                    placeholder="Dirección"
                    aria-label="Editar dirección"
                    className="w-full h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-2.5 text-xs text-[var(--pq-on-surface)]"
                  />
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
        <form onSubmit={handleSubmitNew} className="space-y-3.5">
          {formError && (
            <div className="rounded-xl bg-[var(--pq-error-container)] text-[var(--pq-on-error-container)] px-3 py-2 text-xs font-semibold">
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
                required
                value={nombre}
                onChange={(e) => setNombre(e.target.value)}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-apellido">
                Apellido *
              </label>
              <input
                id="cli-apellido"
                type="text"
                required
                value={apellido}
                onChange={(e) => setApellido(e.target.value)}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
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
                required
                value={cedula}
                onChange={(e) => setCedula(e.target.value)}
                placeholder="V-12345678"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-telefono">
                Teléfono
              </label>
              <input
                id="cli-telefono"
                type="tel"
                value={telefono}
                onChange={(e) => setTelefono(e.target.value)}
                placeholder="0414-1234567"
                className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="cli-direccion">
              Dirección
            </label>
            <input
              id="cli-direccion"
              type="text"
              value={direccion}
              onChange={(e) => setDireccion(e.target.value)}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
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
