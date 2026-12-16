import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, type LoginInput } from '@panqueo/shared';
import { Eye, EyeOff, Lock, Mail, ShieldCheck, ArrowLeft, AlertCircle } from 'lucide-react';
import { FieldError } from '../components/ui/FieldError';
import { useAuth } from '../context/AuthContext';
import { ApiError } from '../lib/api';

export function LoginPage() {
  const { login, verifyMfa, cancelMfa, pendingMfaToken, authNotice, clearAuthNotice } = useAuth();
  const [showPassword, setShowPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [mfaSubmitting, setMfaSubmitting] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const onLogin = handleSubmit(async (data) => {
    clearAuthNotice();
    setError(null);
    try {
      await login(data.email, data.password);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('Error al iniciar sesión. Verifica tus credenciales.');
      }
    }
  });

  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaCode.trim()) {
      setError('Ingresa el código de verificación de 6 dígitos.');
      return;
    }
    setError(null);
    setMfaSubmitting(true);
    try {
      await verifyMfa(mfaCode);
    } catch (err) {
      if (err instanceof ApiError && err.code === 'MFA_TOKEN_INVALIDO') {
        cancelMfa();
        setError('La verificación MFA expiró. Inicia sesión de nuevo.');
      } else if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError('No se pudo verificar el código.');
      }
    } finally {
      setMfaSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[var(--pq-bg)] text-[var(--pq-on-surface)]">
      <div className="w-full max-w-md pq-card rounded-3xl p-6 sm:p-8 space-y-6 pq-enter">
        <div className="flex flex-col items-center text-center gap-2">
          <div className="flex items-center gap-3">
            <img
              src="/PANQUEO%20ICONO.png"
              alt="PanQueo"
              className="w-14 h-14 rounded-2xl object-contain bg-[#ffc107]/15 p-1.5"
            />
            <img
              src="/SPARKLE.png"
              alt="Sparkle capibara"
              className="w-12 h-12 rounded-full object-cover border-2 border-[#ffc107]"
            />
          </div>
          <h1 className="font-display font-bold text-2xl text-[#785900] dark:text-[#fabd00] mt-1">
            PanQueo
          </h1>
          <p className="text-sm text-[var(--pq-on-surface-muted)]">
            {pendingMfaToken
              ? 'Verificación en dos pasos'
              : 'Inicia sesión para gestionar pedidos, inventario FEFO y finanzas'}
          </p>
        </div>

        {authNotice && !error && (
          <div className="rounded-xl border border-[#ffc107]/40 bg-[var(--pq-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--pq-on-surface)]">
            {authNotice}
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--pq-danger-text)]/30 bg-[var(--pq-error-container)] px-3.5 py-2.5 text-xs font-semibold text-[var(--pq-on-error-container)] flex items-start gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {!pendingMfaToken ? (
          <form onSubmit={onLogin} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="login-email">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={errors.email ? 'login-email-err' : undefined}
                  {...register('email')}
                  placeholder="admin@panqueo.com"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-3.5 text-sm text-[var(--pq-on-surface)]"
                />
              </div>
              <FieldError id="login-email-err" message={errors.email?.message} />
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="login-password">
                Contraseña
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  aria-invalid={Boolean(errors.password)}
                  aria-describedby={errors.password ? 'login-password-err' : undefined}
                  {...register('password')}
                  placeholder="••••••••"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-10 text-sm text-[var(--pq-on-surface)]"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]"
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <FieldError id="login-password-err" message={errors.password?.message} />
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm shadow-sm hover:brightness-95 active:scale-[0.99] disabled:opacity-60 transition"
            >
              {isSubmitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleMfa} className="space-y-4">
            <div className="rounded-xl bg-[var(--pq-surface-1)] p-3 text-xs text-[var(--pq-on-surface-muted)] flex items-start gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--pq-accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                Ingresa el código de 6 dígitos de tu aplicación autenticadora o un código de recuperación.
              </span>
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="mfa-code">
                Código TOTP
              </label>
              <input
                id="mfa-code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                className="pq-num w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3.5 text-center text-lg font-bold tracking-widest text-[var(--pq-on-surface)]"
              />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  cancelMfa();
                  setMfaCode('');
                  setError(null);
                }}
                className="h-11 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold flex items-center gap-1.5 hover:bg-[var(--pq-surface-1)]"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Volver
              </button>
              <button
                type="submit"
                disabled={mfaSubmitting}
                className="flex-1 h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm hover:brightness-95 disabled:opacity-60 transition"
              >
                {mfaSubmitting ? 'Verificando...' : 'Verificar código'}
              </button>
            </div>
          </form>
        )}

        <p className="text-center text-[11px] text-[var(--pq-on-surface-muted)]">
          Inversiones Dulsal Johanel C.A. · Sistema Operativo PanQueo
        </p>
      </div>
    </div>
  );
}
