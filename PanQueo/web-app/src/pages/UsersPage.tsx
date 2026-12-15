import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, Users } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { User, UserRole } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { EmptyState, ErrorState, LoadingCards, StatusBadge } from '../components/ui/StateViews';

const ROLES: { value: UserRole; label: string }[] = [
  { value: 'admin', label: 'Administrador' },
  { value: 'desarrollador', label: 'Desarrollador' },
  { value: 'cocinero', label: 'Cocinero' },
  { value: 'vendedor', label: 'Vendedor' },
];

export function UsersPage() {
  const { user: currentUser, esAdminODev } = useAuth();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const usersQuery = useQuery({
    queryKey: ['admin-usuarios'],
    enabled: esAdminODev,
    queryFn: async () => (await apiFetch<User[]>('/admin/usuarios')).data ?? [],
  });

  const roleMutation = useMutation({
    mutationFn: async ({ id, rol }: { id: number; rol: UserRole }) =>
      apiFetch(`/admin/usuarios/${id}/rol`, {
        method: 'PATCH',
        body: JSON.stringify({ rol }),
      }),
    onSuccess: () => {
      showToast('Rol actualizado', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-usuarios'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo cambiar el rol', 'error');
    },
  });

  const stateMutation = useMutation({
    mutationFn: async ({ id, activo }: { id: number; activo: boolean }) =>
      apiFetch(`/admin/usuarios/${id}/estado`, {
        method: 'PATCH',
        body: JSON.stringify({ activo }),
      }),
    onSuccess: (_, vars) => {
      showToast(vars.activo ? 'Cuenta activada' : 'Cuenta desactivada', 'success');
      void queryClient.invalidateQueries({ queryKey: ['admin-usuarios'] });
    },
    onError: (err) => {
      showToast(err instanceof ApiError ? err.message : 'No se pudo actualizar estado', 'error');
    },
  });

  if (!esAdminODev) {
    return (
      <EmptyState
        icon={ShieldCheck}
        title="Acceso restringido"
        message="Solo administradores y desarrolladores pueden gestionar usuarios."
      />
    );
  }

  if (usersQuery.isLoading) return <LoadingCards count={4} />;
  if (usersQuery.isError) {
    return (
      <ErrorState
        message="No se pudo cargar la lista de usuarios."
        onRetry={() => void usersQuery.refetch()}
      />
    );
  }

  const users = usersQuery.data ?? [];
  if (users.length === 0) {
    return (
      <EmptyState icon={Users} title="Sin usuarios" message="No hay usuarios registrados." />
    );
  }

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 pq-enter">
      {users.map((u) => {
        const isMe = currentUser?.id === u.id;
        return (
          <div key={u.id} className="pq-card rounded-2xl p-4 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-display font-bold text-sm truncate">
                  {u.nombre} {u.apellido} {isMe && <span className="text-[var(--pq-on-surface-muted)]">(tú)</span>}
                </div>
                <div className="text-xs text-[var(--pq-on-surface-muted)] truncate">{u.email}</div>
                <div className="flex items-center gap-1.5 mt-1.5">
                  <StatusBadge tone={u.email_verificado ? 'ok' : 'warn'}>
                    {u.email_verificado ? 'Verificado' : 'Sin verificar'}
                  </StatusBadge>
                  {u.mfa_habilitado && <StatusBadge tone="info">MFA</StatusBadge>}
                </div>
              </div>
              <button
                type="button"
                disabled={isMe || stateMutation.isPending}
                onClick={() => stateMutation.mutate({ id: u.id, activo: !u.activo })}
                className={`h-8 px-3 rounded-lg text-xs font-bold disabled:opacity-50 ${
                  u.activo
                    ? 'border border-[var(--pq-danger-text)]/40 text-[var(--pq-danger-text)]'
                    : 'bg-[#ffc107] text-[#261a00]'
                }`}
              >
                {u.activo ? 'Desactivar' : 'Activar'}
              </button>
            </div>

            <div className="flex items-center gap-2 pt-2 border-t border-[var(--pq-border)]">
              <label htmlFor={`user-role-${u.id}`} className="text-xs font-bold text-[var(--pq-on-surface-muted)]">
                Rol
              </label>
              <select
                id={`user-role-${u.id}`}
                value={u.rol}
                disabled={isMe || roleMutation.isPending}
                onChange={(e) =>
                  roleMutation.mutate({ id: u.id, rol: e.target.value as UserRole })
                }
                className="flex-1 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-2.5 text-xs font-semibold disabled:opacity-50"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        );
      })}
    </div>
  );
}
