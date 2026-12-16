import { useEffect, useState } from 'react';
import { useForm, type Resolver } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  cambiarPasswordSchema,
  perfilUpdateSchema,
  tasaCreateSchema,
  type CambiarPasswordInput,
  type PerfilUpdateInput,
  type TasaCreateInput,
} from '@panqueo/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, KeyRound, RefreshCw, Laptop, LogOut, Copy } from 'lucide-react';
import { apiFetch, ApiError } from '../lib/api';
import type { SessionInfo } from '../lib/types';
import { useAuth } from '../context/AuthContext';
import { useCurrency } from '../context/CurrencyContext';
import { useTheme } from '../context/ThemeContext';
import { useToast } from '../context/ToastContext';
import { FieldError } from '../components/ui/FieldError';
import { StatusBadge } from '../components/ui/StateViews';

const ROL_LABELS: Record<string, string> = {
  admin: 'Administrador',
  desarrollador: 'Desarrollador',
  cocinero: 'Cocinero',
  vendedor: 'Vendedor',
};

export function ProfilePage() {
  const { user, refreshProfile, esAdminODev } = useAuth();
  const { rateUsd, rateEur, fmtRate, syncBcv, saveManualRate } = useCurrency();
  const { isDark, toggleTheme } = useTheme();
  const { showToast } = useToast();
  const queryClient = useQueryClient();

  const [pwdConfirm, setPwdConfirm] = useState('');
  const [pwdConfirmErr, setPwdConfirmErr] = useState<string | null>(null);

  const [mfaPwd, setMfaPwd] = useState('');
  const [mfaSecret, setMfaSecret] = useState<string | null>(null);
  const [mfaCode, setMfaCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[]>([]);
  const [mfaDisablePwd, setMfaDisablePwd] = useState('');
  const [mfaDisableCode, setMfaDisableCode] = useState('');

  const [syncingRate, setSyncingRate] = useState(false);

  const profileForm = useForm<PerfilUpdateInput>({
    resolver: zodResolver(perfilUpdateSchema),
    defaultValues: {
      nombre: user?.nombre || '',
      apellido: user?.apellido || '',
      telefono: user?.telefono || '',
    },
  });

  const rateForm = useForm<TasaCreateInput>({
    resolver: zodResolver(tasaCreateSchema) as Resolver<TasaCreateInput>,
    defaultValues: {
      valor_bs_por_usd: rateUsd ?? 0,
      valor_bs_por_eur: rateEur ?? null,
    },
  });

  const pwdForm = useForm<CambiarPasswordInput>({
    resolver: zodResolver(cambiarPasswordSchema),
    defaultValues: { password_actual: '', password_nueva: '' },
  });

  useEffect(() => {
    profileForm.reset({
      nombre: user?.nombre || '',
      apellido: user?.apellido || '',
      telefono: user?.telefono || '',
    });
  }, [user, profileForm]);

  useEffect(() => {
    rateForm.reset({
      valor_bs_por_usd: rateUsd ?? ('' as unknown as number),
      valor_bs_por_eur: rateEur ?? ('' as unknown as number | null),
    });
  }, [rateUsd, rateEur, rateForm]);

  const mfaQuery = useQuery({
    queryKey: ['auth-mfa-estado'],
    queryFn: async () =>
      (await apiFetch<{ habilitado: boolean; pendiente: boolean; codigos_restantes: number }>(
        '/auth/mfa/estado',
      )).data ?? { habilitado: false, pendiente: false, codigos_restantes: 0 },
  });

  const sessionsQuery = useQuery({
    queryKey: ['auth-sesiones'],
    queryFn: async () => (await apiFetch<SessionInfo[]>('/auth/sesiones')).data ?? [],
  });

  const onSaveProfile = profileForm.handleSubmit(async (data) => {
    try {
      await apiFetch('/auth/perfil', {
        method: 'PUT',
        body: JSON.stringify({
          nombre: data.nombre.trim(),
          apellido: data.apellido.trim(),
          telefono: data.telefono.trim(),
        }),
      });
      await refreshProfile();
      showToast('Perfil actualizado', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo actualizar el perfil', 'error');
    }
  });

  const onChangePassword = pwdForm.handleSubmit(async (data) => {
    setPwdConfirmErr(null);
    if (data.password_nueva.length < 12) {
      pwdForm.setError('password_nueva', {
        message: 'La nueva contraseña debe tener al menos 12 caracteres',
      });
      return;
    }
    if (data.password_nueva !== pwdConfirm) {
      setPwdConfirmErr('Las contraseñas no coinciden');
      return;
    }
    try {
      await apiFetch('/auth/cambiar-password', {
        method: 'POST',
        body: JSON.stringify(data),
      });
      pwdForm.reset();
      setPwdConfirm('');
      showToast('Contraseña actualizada', 'success');
      void queryClient.invalidateQueries({ queryKey: ['auth-sesiones'] });
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo cambiar la contraseña', 'error');
    }
  });

  const handleStartMfa = async () => {
    if (!mfaPwd) return showToast('Ingresa tu contraseña para generar secreto MFA', 'error');
    try {
      const res = await apiFetch<{ secreto: string }>('/auth/mfa/iniciar', {
        method: 'POST',
        body: JSON.stringify({ password: mfaPwd }),
      });
      setMfaSecret(res.data?.secreto || null);
      setMfaRecoveryCodes([]);
      setMfaPwd('');
      void queryClient.invalidateQueries({ queryKey: ['auth-mfa-estado'] });
      showToast('Secreto TOTP generado', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo iniciar MFA', 'error');
    }
  };

  const handleActivateMfa = async () => {
    if (!mfaCode.trim()) return showToast('Ingresa el código de 6 dígitos', 'error');
    try {
      const res = await apiFetch<{ codigos_recuperacion?: string[] }>('/auth/mfa/activar', {
        method: 'POST',
        body: JSON.stringify({ code: mfaCode.trim() }),
      });
      setMfaCode('');
      setMfaSecret(null);
      setMfaRecoveryCodes(res.data?.codigos_recuperacion ?? []);
      void queryClient.invalidateQueries({ queryKey: ['auth-mfa-estado'] });
      showToast('MFA activada correctamente', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'Código MFA inválido', 'error');
    }
  };

  const handleDisableMfa = async () => {
    if (!mfaDisablePwd || !mfaDisableCode.trim()) {
      return showToast('Ingresa tu contraseña y un código TOTP', 'error');
    }
    try {
      await apiFetch('/auth/mfa/desactivar', {
        method: 'POST',
        body: JSON.stringify({ password: mfaDisablePwd, code: mfaDisableCode.trim() }),
      });
      setMfaDisablePwd('');
      setMfaDisableCode('');
      setMfaRecoveryCodes([]);
      void queryClient.invalidateQueries({ queryKey: ['auth-mfa-estado'] });
      showToast('MFA desactivada', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo desactivar MFA', 'error');
    }
  };

  const handleSyncBcv = async () => {
    setSyncingRate(true);
    try {
      await syncBcv();
      showToast('Tasas BCV sincronizadas', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo sincronizar con BCV', 'error');
    } finally {
      setSyncingRate(false);
    }
  };

  const onManualRate = rateForm.handleSubmit(async (data) => {
    try {
      await saveManualRate(data.valor_bs_por_usd, data.valor_bs_por_eur ?? null);
      showToast('Tasa manual guardada', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo guardar tasa', 'error');
    }
  });

  const revokeSession = async (id: string) => {
    try {
      await apiFetch(`/auth/sesiones/${encodeURIComponent(id)}`, { method: 'DELETE' });
      void queryClient.invalidateQueries({ queryKey: ['auth-sesiones'] });
      showToast('Sesión revocada', 'success');
    } catch (err) {
      showToast(err instanceof ApiError ? err.message : 'No se pudo revocar la sesión', 'error');
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 pq-enter">
      {/* Perfil */}
      <section className="pq-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-3.5">
          <img
            src="/SPARKLE.png"
            alt="Avatar Sparkle"
            className="w-14 h-14 rounded-full object-cover border-2 border-[#ffc107]"
          />
          <div>
            <h2 className="font-display font-bold text-lg">
              {user?.nombre} {user?.apellido}
            </h2>
            <p className="text-xs text-[var(--pq-on-surface-muted)]">{user?.email}</p>
            <StatusBadge tone="warn" className="mt-1">
              {ROL_LABELS[user?.rol || ''] || user?.rol}
            </StatusBadge>
          </div>
        </div>

        <form onSubmit={onSaveProfile} noValidate className="space-y-3 pt-2 border-t border-[var(--pq-border)]">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="prof-nombre">
                Nombre
              </label>
              <input
                id="prof-nombre"
                type="text"
                aria-invalid={Boolean(profileForm.formState.errors.nombre)}
                aria-describedby={profileForm.formState.errors.nombre ? 'prof-nombre-err' : undefined}
                {...profileForm.register('nombre')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="prof-nombre-err" message={profileForm.formState.errors.nombre?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="prof-apellido">
                Apellido
              </label>
              <input
                id="prof-apellido"
                type="text"
                aria-invalid={Boolean(profileForm.formState.errors.apellido)}
                aria-describedby={profileForm.formState.errors.apellido ? 'prof-apellido-err' : undefined}
                {...profileForm.register('apellido')}
                className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
              />
              <FieldError id="prof-apellido-err" message={profileForm.formState.errors.apellido?.message} />
            </div>
          </div>
          <div>
            <label className="block text-xs font-bold text-[var(--pq-on-surface-muted)] mb-1" htmlFor="prof-tel">
              Teléfono
            </label>
            <input
              id="prof-tel"
              type="tel"
              aria-invalid={Boolean(profileForm.formState.errors.telefono)}
              aria-describedby={profileForm.formState.errors.telefono ? 'prof-tel-err' : undefined}
              {...profileForm.register('telefono')}
              className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="prof-tel-err" message={profileForm.formState.errors.telefono?.message} />
          </div>
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={toggleTheme}
              className="text-xs font-bold text-[var(--pq-accent-text)] hover:underline"
            >
              Tema: {isDark ? 'Oscuro' : 'Claro'} (cambiar)
            </button>
            <button
              type="submit"
              disabled={profileForm.formState.isSubmitting}
              className="h-10 px-5 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs hover:brightness-95 disabled:opacity-60"
            >
              {profileForm.formState.isSubmitting ? 'Guardando...' : 'Guardar Perfil'}
            </button>
          </div>
        </form>
      </section>

      {/* Tasas BCV */}
      <section className="pq-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="font-display font-bold text-base">Tasas de Cambio BCV</h3>
          {esAdminODev && (
            <button
              type="button"
              disabled={syncingRate}
              onClick={() => void handleSyncBcv()}
              className="h-9 px-3.5 rounded-xl bg-[#785900] text-white text-xs font-bold inline-flex items-center gap-1.5"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncingRate ? 'animate-spin' : ''}`} aria-hidden="true" />
              Sincronizar BCV
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-[var(--pq-surface-1)] p-3">
            <div className="text-xs text-[var(--pq-on-surface-muted)]">USD vigente</div>
            <div className="pq-num font-display font-bold text-xl mt-0.5">
              {fmtRate(rateUsd)} Bs.
            </div>
          </div>
          <div className="rounded-xl bg-[var(--pq-surface-1)] p-3">
            <div className="text-xs text-[var(--pq-on-surface-muted)]">EUR vigente</div>
            <div className="pq-num font-display font-bold text-xl mt-0.5">
              {fmtRate(rateEur)} Bs.
            </div>
          </div>
        </div>
        {esAdminODev && (
          <form onSubmit={onManualRate} noValidate className="space-y-2.5 pt-2 border-t border-[var(--pq-border)]">
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Bs por USD"
                  aria-label="Tasa manual USD"
                  aria-invalid={Boolean(rateForm.formState.errors.valor_bs_por_usd)}
                  aria-describedby={rateForm.formState.errors.valor_bs_por_usd ? 'prof-rate-usd-err' : undefined}
                  {...rateForm.register('valor_bs_por_usd')}
                  className="pq-num w-full h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs"
                />
                <FieldError id="prof-rate-usd-err" message={rateForm.formState.errors.valor_bs_por_usd?.message} />
              </div>
              <div>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Bs por EUR (opc.)"
                  aria-label="Tasa manual EUR"
                  aria-invalid={Boolean(rateForm.formState.errors.valor_bs_por_eur)}
                  aria-describedby={rateForm.formState.errors.valor_bs_por_eur ? 'prof-rate-eur-err' : undefined}
                  {...rateForm.register('valor_bs_por_eur')}
                  className="pq-num w-full h-9 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-xs"
                />
                <FieldError id="prof-rate-eur-err" message={rateForm.formState.errors.valor_bs_por_eur?.message} />
              </div>
            </div>
            <button
              type="submit"
              disabled={rateForm.formState.isSubmitting}
              className="h-9 px-4 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-xs disabled:opacity-60"
            >
              {rateForm.formState.isSubmitting ? 'Guardando...' : 'Guardar tasa manual'}
            </button>
          </form>
        )}
      </section>

      {/* Seguridad y Contraseña */}
      <section className="pq-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
          <h3 className="font-display font-bold text-base">Cambiar Contraseña</h3>
        </div>
        <form onSubmit={onChangePassword} noValidate className="space-y-2.5">
          <div>
            <input
              type="password"
              aria-label="Contraseña actual"
              aria-invalid={Boolean(pwdForm.formState.errors.password_actual)}
              aria-describedby={pwdForm.formState.errors.password_actual ? 'pwd-actual-err' : undefined}
              {...pwdForm.register('password_actual')}
              placeholder="Contraseña actual"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="pwd-actual-err" message={pwdForm.formState.errors.password_actual?.message} />
          </div>
          <div>
            <input
              type="password"
              aria-label="Nueva contraseña"
              aria-invalid={Boolean(pwdForm.formState.errors.password_nueva)}
              aria-describedby={pwdForm.formState.errors.password_nueva ? 'pwd-nueva-err' : undefined}
              {...pwdForm.register('password_nueva')}
              placeholder="Nueva contraseña (mín. 12 caracteres)"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="pwd-nueva-err" message={pwdForm.formState.errors.password_nueva?.message} />
          </div>
          <div>
            <input
              type="password"
              aria-label="Confirmar nueva contraseña"
              aria-invalid={Boolean(pwdConfirmErr)}
              aria-describedby={pwdConfirmErr ? 'pwd-confirm-err' : undefined}
              value={pwdConfirm}
              onChange={(e) => {
                setPwdConfirm(e.target.value);
                if (pwdConfirmErr) setPwdConfirmErr(null);
              }}
              placeholder="Confirmar nueva contraseña"
              className="w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm"
            />
            <FieldError id="pwd-confirm-err" message={pwdConfirmErr ?? undefined} />
          </div>
          <button
            type="submit"
            disabled={pwdForm.formState.isSubmitting}
            className="h-10 px-4 rounded-xl bg-[#785900] text-white font-bold text-xs disabled:opacity-60"
          >
            {pwdForm.formState.isSubmitting ? 'Actualizando...' : 'Actualizar contraseña'}
          </button>
        </form>
      </section>

      {/* MFA + Sesiones */}
      <section className="pq-card rounded-2xl p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[var(--pq-accent-text)]" aria-hidden="true" />
            <h3 className="font-display font-bold text-base">Verificación en dos pasos (MFA)</h3>
          </div>
          <StatusBadge tone={mfaQuery.data?.habilitado ? 'ok' : 'neutral'}>
            {mfaQuery.data?.habilitado ? 'Activa' : 'Desactivada'}
          </StatusBadge>
        </div>

        {!mfaQuery.data?.habilitado ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex gap-2">
              <input
                type="password"
                aria-label="Contraseña para iniciar MFA"
                value={mfaPwd}
                onChange={(e) => setMfaPwd(e.target.value)}
                placeholder="Tu contraseña"
                className="flex-1 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3"
              />
              <button
                type="button"
                onClick={() => void handleStartMfa()}
                className="h-9 px-3 rounded-lg bg-[#ffc107] text-[#261a00] font-bold"
              >
                Generar secreto
              </button>
            </div>
            {(mfaSecret || mfaQuery.data?.pendiente) && (
              <div className="rounded-xl bg-[var(--pq-surface-1)] p-3 space-y-2">
                {mfaSecret ? (
                  <div>
                    Secreto TOTP: <code className="font-mono font-bold select-all">{mfaSecret}</code>
                  </div>
                ) : (
                  <div className="text-[var(--pq-on-surface-muted)]">
                    Tienes una configuración MFA pendiente. Ingresa el código de tu app autenticadora o genera un nuevo secreto.
                  </div>
                )}
                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="Código TOTP de 6 dígitos"
                    value={mfaCode}
                    onChange={(e) => setMfaCode(e.target.value)}
                    placeholder="Código de 6 dígitos"
                    className="pq-num flex-1 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface)] px-3"
                  />
                  <button
                    type="button"
                    onClick={() => void handleActivateMfa()}
                    className="h-9 px-3 rounded-lg bg-emerald-700 text-white font-bold"
                  >
                    Activar
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-2.5 text-xs">
            {mfaRecoveryCodes.length > 0 && (
              <div className="rounded-xl border border-[#ffc107]/40 bg-[var(--pq-warn-bg)] p-3 space-y-2">
                <div className="font-bold text-[var(--pq-on-surface)]">
                  Guarda tus códigos de recuperación (se muestran una sola vez):
                </div>
                <div className="grid grid-cols-2 gap-1.5 font-mono text-[11px]">
                  {mfaRecoveryCodes.map((c) => (
                    <code key={c} className="rounded bg-[var(--pq-surface)] px-2 py-1 text-center font-bold">
                      {c}
                    </code>
                  ))}
                </div>
                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.clipboard?.writeText) {
                        void navigator.clipboard.writeText(mfaRecoveryCodes.join('\n'));
                        showToast('Códigos copiados al portapapeles', 'success');
                      }
                    }}
                    className="h-8 px-3 rounded-lg bg-[#ffc107] text-[#261a00] font-bold inline-flex items-center gap-1"
                  >
                    <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                    Copiar
                  </button>
                  <button
                    type="button"
                    onClick={() => setMfaRecoveryCodes([])}
                    className="h-8 px-3 rounded-lg border border-[var(--pq-border)] font-semibold"
                  >
                    Entendido
                  </button>
                </div>
              </div>
            )}
            <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)]">
              Códigos de recuperación restantes: <strong>{mfaQuery.data.codigos_restantes}</strong>
            </div>
            <div className="flex flex-wrap gap-2">
              <input
                type="password"
                aria-label="Contraseña para desactivar MFA"
                value={mfaDisablePwd}
                onChange={(e) => setMfaDisablePwd(e.target.value)}
                placeholder="Contraseña"
                className="flex-1 min-w-[120px] h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3"
              />
              <input
                type="text"
                aria-label="Código TOTP para desactivar MFA"
                value={mfaDisableCode}
                onChange={(e) => setMfaDisableCode(e.target.value)}
                placeholder="Código TOTP"
                className="pq-num w-28 h-9 rounded-lg border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3"
              />
              <button
                type="button"
                onClick={() => void handleDisableMfa()}
                className="h-9 px-3 rounded-lg bg-[#ba1a1a] text-white font-bold"
              >
                Desactivar MFA
              </button>
            </div>
          </div>
        )}

        <div className="pt-3 border-t border-[var(--pq-border)] space-y-2">
          <div className="flex items-center gap-2 text-xs font-bold uppercase text-[var(--pq-on-surface-muted)]">
            <Laptop className="w-3.5 h-3.5" aria-hidden="true" />
            Sesiones Activas ({sessionsQuery.data?.length ?? 0})
          </div>
          <div className="space-y-1.5 max-h-44 overflow-y-auto">
            {(sessionsQuery.data ?? []).map((s) => (
              <div
                key={s.id}
                className="rounded-xl bg-[var(--pq-surface-1)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-semibold truncate">
                    {s.ip || 'IP local'} {s.actual ? '· Sesión actual' : ''}
                  </div>
                  <div className="pq-num text-[11px] text-[var(--pq-on-surface-muted)] truncate">
                    {s.creada_at ? new Date(s.creada_at).toLocaleString('es-VE') : ''}
                  </div>
                </div>
                {!s.actual && (
                  <button
                    type="button"
                    onClick={() => void revokeSession(s.id)}
                    className="text-[var(--pq-danger-text)] font-bold inline-flex items-center gap-1"
                  >
                    <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
                    Revocar
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
