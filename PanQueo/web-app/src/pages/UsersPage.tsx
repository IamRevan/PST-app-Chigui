import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { usuarioCreateSchema, type UsuarioCreateInput } from '@panqueo/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Eye, EyeOff, ShieldCheck, UserPlus, Users } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { User, UserRole } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { Modal } from '../components/ui/Modal';
import { FieldError } from '../components/ui/FieldError';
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
  const [searchParams, setSearchParams] = useSearchParams();

  const [createOpen, setCreateOpen] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const form = useForm<UsuarioCreateInput>({
    resolver: zodResolver(usuarioCreateSchema),
    defaultValues: {
      nombre: '',
      apellido: '',
      email: '',
      telefono: '',
      password: '',
      rol: 'vendedor',
    },
  });

  useEffect(() => {
    if (esAdminODev && searchParams.get('nuevo') === '1') {
      setCreateOpen(true);
      const next = new URLSearchParams(searchParams);
      next.delete('nuevo');
      setSearchParams(next, { replace: true });
    }
  }, [esAdminODev, searchParams, setSearchParams]);

  const usersQuery = useQuery({
    queryKey: ['admin-usuarios'],
    enabled: esAdminODev,
    queryFn: async () => (await apiFetch<User[]>('/admin/usuarios')).data ?? [],
  });

  const createMutation = useMutation({
    mutationFn: async (data: UsuarioCreateInput) =>
      apiFetch<{ user?: User }>('/admin/usuarios', {
        method: 'POST',
        body: JSON.stringify(data),
      }),
    onSuccess: (res) => {
      showToast(res.message || 'Usuario creado correctamente', 'success');
      setCreateOpen(false);
      setFormError(null);
      setShowPassword(false);
      form.reset();
      void queryClient.invalidateQueries({ queryKey: ['admin-usuarios'] });
    },
    onError: (err) => {
      const msg = err instanceof ApiError ? err.message : 'No se pudo crear el usuario';
      setFormError(msg);
      showToast(msg, 'error');
    },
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

  const handleCloseCreate = () => {
    setCreateOpen(false);
    setFormError(null);
    setShowPassword(false);
    form.reset();
  };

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

  return (
    <div className="space-y-4 pq-enter">
      {/* Header bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs text-[var(--pq-on-surface-muted)]">
            <span className="pq-num font-bold text-[var(--pq-on-surface)]">{users.length}</span>{' '}
            {users.length === 1 ? 'usuario registrado' : 'usuarios registrados'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setFormError(null);
            setCreateOpen(true);
          }}
          data-testid="new-user-button"
          className="h-10 px-4 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs sm:text-sm inline-flex items-center gap-2 shadow-sm hover:brightness-95 transition"
        >
          <UserPlus className="w-4 h-4" aria-hidden="true" />
          + Nuevo Usuario
        </button>
      </div>

      {users.length === 0 ? (
        <EmptyState icon={Users} title="Sin usuarios" message="No hay usuarios registrados." />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {users.map((u) => {
            const isMe = currentUser?.id === u.id;
            return (
              <div key={u.id} className="pq-card rounded-2xl p-4 space-y-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-display font-bold text-sm truncate">
                      {u.nombre} {u.apellido}{' '}
                      {isMe && <span className="text-[var(--pq-on-surface-muted)]">(tú)</span>}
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
                  <label
                    htmlFor={`user-role-${u.id}`}
                    className="text-xs font-bold text-[var(--pq-on-surface-muted)]"
                  >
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
      )}

      {/* Modal Nuevo Usuario */}
      <Modal
        open={createOpen}
        onClose={handleCloseCreate}
        title="Nuevo Usuario"
        subtitle="Crea una cuenta verificada y asigna su rol operativo."
      >
        <form
          onSubmit={form.handleSubmit((data) => {
            setFormError(null);
            createMutation.mutate(data);
          })}
          className="space-y-3.5"
          noValidate
        >
          {formError && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--pq-danger-text)]/35 bg-[var(--pq-danger-text)]/10 px-3 py-2 text-xs font-medium text-[var(--pq-danger-text)]"
            >
              {formError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nu-nombre" className="block text-xs font-bold mb-1">
                Nombre *
              </label>
              <input
                id="nu-nombre"
                type="text"
                autoComplete="given-name"
                aria-invalid={Boolean(form.formState.errors.nombre)}
                aria-describedby={form.formState.errors.nombre ? 'nu-nombre-err' : undefined}
                {...form.register('nombre')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
                placeholder="Ej. María"
              />
              <FieldError id="nu-nombre-err" message={form.formState.errors.nombre?.message} />
            </div>

            <div>
              <label htmlFor="nu-apellido" className="block text-xs font-bold mb-1">
                Apellido *
              </label>
              <input
                id="nu-apellido"
                type="text"
                autoComplete="family-name"
                aria-invalid={Boolean(form.formState.errors.apellido)}
                aria-describedby={form.formState.errors.apellido ? 'nu-apellido-err' : undefined}
                {...form.register('apellido')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
                placeholder="Ej. González"
              />
              <FieldError id="nu-apellido-err" message={form.formState.errors.apellido?.message} />
            </div>
          </div>

          <div>
            <label htmlFor="nu-email" className="block text-xs font-bold mb-1">
              Correo electrónico *
            </label>
            <input
              id="nu-email"
              type="email"
              autoComplete="email"
              aria-invalid={Boolean(form.formState.errors.email)}
              aria-describedby={form.formState.errors.email ? 'nu-email-err' : undefined}
              {...form.register('email')}
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              placeholder="usuario@panqueo.com"
            />
            <FieldError id="nu-email-err" message={form.formState.errors.email?.message} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="nu-telefono" className="block text-xs font-bold mb-1">
                Teléfono *
              </label>
              <input
                id="nu-telefono"
                type="tel"
                autoComplete="tel"
                aria-invalid={Boolean(form.formState.errors.telefono)}
                aria-describedby={form.formState.errors.telefono ? 'nu-telefono-err' : undefined}
                {...form.register('telefono')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
                placeholder="0414-0000000"
              />
              <FieldError id="nu-telefono-err" message={form.formState.errors.telefono?.message} />
            </div>

            <div>
              <label htmlFor="nu-rol" className="block text-xs font-bold mb-1">
                Rol
              </label>
              <select
                id="nu-rol"
                aria-invalid={Boolean(form.formState.errors.rol)}
                aria-describedby={form.formState.errors.rol ? 'nu-rol-err' : undefined}
                {...form.register('rol')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm font-semibold"
              >
                {ROLES.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
              <FieldError id="nu-rol-err" message={form.formState.errors.rol?.message} />
            </div>
          </div>

          <div>
            <label htmlFor="nu-password" className="block text-xs font-bold mb-1">
              Contraseña inicial *
            </label>
            <div className="relative">
              <input
                id="nu-password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="new-password"
                aria-invalid={Boolean(form.formState.errors.password)}
                aria-describedby={form.formState.errors.password ? 'nu-password-err' : undefined}
                {...form.register('password')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-3 pr-10 text-sm"
                placeholder="Mín. 12 caracteres (Aa1!)"
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-lg flex items-center justify-center text-[var(--pq-on-surface-muted)] hover:bg-[var(--pq-surface-2)]"
              >
                {showPassword ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p className="text-[11px] text-[var(--pq-on-surface-muted)] mt-1">
              Mínimo 12 caracteres, incluyendo mayúscula, minúscula, número y símbolo.
            </p>
            <FieldError id="nu-password-err" message={form.formState.errors.password?.message} />
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-[var(--pq-border)]">
            <button
              type="button"
              onClick={handleCloseCreate}
              className="h-10 px-4 rounded-xl border border-[var(--pq-border)] text-xs font-bold text-[var(--pq-on-surface-muted)] hover:bg-[var(--pq-surface-1)]"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] text-xs font-bold shadow-sm hover:brightness-95 disabled:opacity-50"
            >
              {createMutation.isPending ? 'Creando...' : 'Crear Usuario'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
