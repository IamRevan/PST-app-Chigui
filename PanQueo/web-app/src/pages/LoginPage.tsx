import React, { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import {
  loginSchema,
  restablecerPasswordSchema,
  solicitarRecuperacionSchema,
  type LoginInput,
  type RestablecerPasswordInput,
  type SolicitarRecuperacionInput,
} from '@panqueo/shared';
import {
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  ArrowLeft,
  AlertCircle,
  KeyRound,
  MailCheck,
  CheckCircle2,
} from 'lucide-react';
import { FieldError } from '../components/ui/FieldError';
import { useAuth } from '../context/AuthContext';
import { apiFetch, ApiError } from '../lib/api';

const REMEMBER_EMAIL_KEY = 'pq_remember_email';

type AuthView = 'login' | 'forgot-request' | 'forgot-sent' | 'forgot-reset' | 'forgot-done';

export function LoginPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { login, verifyMfa, cancelMfa, pendingMfaToken, authNotice, clearAuthNotice } = useAuth();
  const savedEmail = (() => {
    try {
      return localStorage.getItem(REMEMBER_EMAIL_KEY) || '';
    } catch {
      return '';
    }
  })();

  const [view, setView] = useState<AuthView>('login');
  const [rememberMe, setRememberMe] = useState<boolean>(Boolean(savedEmail));
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [mfaSubmitting, setMfaSubmitting] = useState(false);
  const [confirmPassword, setConfirmPassword] = useState('');
  const [confirmError, setConfirmError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: savedEmail, password: '' },
  });

  const recoveryForm = useForm<SolicitarRecuperacionInput>({
    resolver: zodResolver(solicitarRecuperacionSchema),
    defaultValues: { email: savedEmail },
  });

  const resetForm = useForm<RestablecerPasswordInput>({
    resolver: zodResolver(restablecerPasswordSchema),
    defaultValues: { token: '', password: '' },
  });

  useEffect(() => {
    const resetParam = searchParams.get('reset');
    const verifyParam = searchParams.get('verify');

    if (resetParam) {
      resetForm.setValue('token', resetParam);
      setView('forgot-reset');
      setError(null);
      const next = new URLSearchParams(searchParams);
      next.delete('reset');
      setSearchParams(next, { replace: true });
      return;
    }

    if (verifyParam) {
      const next = new URLSearchParams(searchParams);
      next.delete('verify');
      setSearchParams(next, { replace: true });
      (async () => {
        try {
          const res = await apiFetch('/auth/verificar-email', {
            method: 'POST',
            body: JSON.stringify({ token: verifyParam }),
            skipAuthRedirect: true,
          });
          setInfo(res.message || 'Correo verificado correctamente. Ya puedes iniciar sesión.');
        } catch (err) {
          setError(
            err instanceof ApiError
              ? err.message
              : 'El enlace de verificación no es válido o ya expiró.',
          );
        }
      })();
    }
  }, [searchParams, setSearchParams, resetForm]);

  const persistRememberedEmail = (email: string) => {
    try {
      if (rememberMe) {
        localStorage.setItem(REMEMBER_EMAIL_KEY, email.trim().toLowerCase());
      } else {
        localStorage.removeItem(REMEMBER_EMAIL_KEY);
      }
    } catch {
      // Ignorar si localStorage no está disponible
    }
  };

  const onLogin = handleSubmit(async (data) => {
    clearAuthNotice();
    setError(null);
    setInfo(null);
    setNeedsVerification(false);
    try {
      persistRememberedEmail(data.email);
      await login(data.email, data.password);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.code === 'EMAIL_NO_VERIFICADO') {
          setNeedsVerification(true);
        }
        setError(err.message);
      } else {
        setError('Error al iniciar sesión. Verifica tus credenciales.');
      }
    }
  });

  const handleResendVerification = async () => {
    const email = getValues('email').trim();
    if (!email) {
      setError('Escribe tu correo electrónico para reenviar la verificación.');
      return;
    }
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch('/auth/reenviar-verificacion', {
        method: 'POST',
        body: JSON.stringify({ email }),
        skipAuthRedirect: true,
      });
      setInfo(
        res.message ||
          'Si el correo está registrado y pendiente de verificación, enviaremos un nuevo enlace.',
      );
      setNeedsVerification(false);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : 'No se pudo reenviar el correo de verificación.',
      );
    }
  };

  const handleRequestRecovery = recoveryForm.handleSubmit(async (data) => {
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch('/auth/solicitar-recuperacion', {
        method: 'POST',
        body: JSON.stringify({ email: data.email }),
        skipAuthRedirect: true,
      });
      setInfo(
        res.message ||
          'Si el correo está registrado, recibirás las instrucciones para restablecer tu contraseña.',
      );
      setView('forgot-sent');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudo enviar la solicitud de recuperación.',
      );
    }
  });

  const handleResetPassword = resetForm.handleSubmit(async (data) => {
    if (data.password !== confirmPassword) {
      setConfirmError('Las contraseñas no coinciden.');
      return;
    }
    setConfirmError(null);
    setError(null);
    setInfo(null);
    try {
      const res = await apiFetch('/auth/restablecer-password', {
        method: 'POST',
        body: JSON.stringify({ token: data.token, password: data.password }),
        skipAuthRedirect: true,
      });
      setInfo(res.message || 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.');
      setConfirmPassword('');
      resetForm.reset({ token: '', password: '' });
      setView('forgot-done');
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : 'No se pudo restablecer la contraseña.',
      );
    }
  });

  const backToLogin = () => {
    setError(null);
    setInfo(null);
    setConfirmError(null);
    setView('login');
  };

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
              : view === 'login'
                ? 'Inicia sesión para gestionar pedidos, inventario FEFO y finanzas'
                : 'Recuperación de acceso a tu cuenta PanQueo'}
          </p>
        </div>

        {(authNotice || info) && !error && (
          <div className="rounded-xl border border-[#ffc107]/40 bg-[var(--pq-warn-bg)] px-3.5 py-2.5 text-xs font-medium text-[var(--pq-on-surface)]">
            {info || authNotice}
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

        {pendingMfaToken ? (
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
        ) : view === 'login' ? (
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

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <label
                htmlFor="login-remember"
                className="inline-flex items-center gap-2 text-xs font-medium text-[var(--pq-on-surface-muted)] cursor-pointer select-none"
              >
                <input
                  id="login-remember"
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="w-4 h-4 rounded border-[var(--pq-border)] accent-[#ffc107] cursor-pointer"
                />
                Recuérdame
              </label>

              <button
                type="button"
                onClick={() => {
                  const typedEmail = getValues('email').trim();
                  if (typedEmail) recoveryForm.setValue('email', typedEmail);
                  setError(null);
                  setInfo(null);
                  setView('forgot-request');
                }}
                className="text-xs font-semibold text-[#785900] dark:text-[#fabd00] hover:underline"
              >
                ¿Olvidaste tu contraseña?
              </button>
            </div>

            {needsVerification && (
              <button
                type="button"
                onClick={handleResendVerification}
                className="w-full text-center text-xs font-semibold text-[#785900] dark:text-[#fabd00] hover:underline"
              >
                Reenviar correo de verificación
              </button>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm shadow-sm hover:brightness-95 active:scale-[0.99] disabled:opacity-60 transition"
            >
              {isSubmitting ? 'Iniciando sesión...' : 'Iniciar sesión'}
            </button>
          </form>
        ) : view === 'forgot-request' ? (
          <form onSubmit={handleRequestRecovery} noValidate className="space-y-4">
            <p className="text-xs text-[var(--pq-on-surface-muted)]">
              Ingresa el correo asociado a tu cuenta. Te enviaremos un enlace y token para restablecer tu contraseña.
            </p>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="recovery-email">
                Correo electrónico
              </label>
              <div className="relative">
                <Mail
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="recovery-email"
                  type="email"
                  autoComplete="email"
                  aria-invalid={Boolean(recoveryForm.formState.errors.email)}
                  aria-describedby={recoveryForm.formState.errors.email ? 'recovery-email-err' : undefined}
                  {...recoveryForm.register('email')}
                  placeholder="admin@panqueo.com"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-3.5 text-sm text-[var(--pq-on-surface)]"
                />
              </div>
              <FieldError id="recovery-email-err" message={recoveryForm.formState.errors.email?.message} />
            </div>
            <button
              type="submit"
              disabled={recoveryForm.formState.isSubmitting}
              className="w-full h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm shadow-sm hover:brightness-95 disabled:opacity-60 transition"
            >
              {recoveryForm.formState.isSubmitting ? 'Enviando solicitud...' : 'Enviar enlace de recuperación'}
            </button>
            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={backToLogin}
                className="text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)] inline-flex items-center gap-1"
              >
                <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
                Volver al login
              </button>
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setView('forgot-reset');
                }}
                className="text-xs font-semibold text-[#785900] dark:text-[#fabd00] hover:underline"
              >
                Ya tengo un token
              </button>
            </div>
          </form>
        ) : view === 'forgot-sent' ? (
          <div className="space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[#ffc107]/15 flex items-center justify-center text-[#785900] dark:text-[#fabd00]">
              <MailCheck className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-[var(--pq-on-surface)]">
              Revisa tu correo electrónico
            </p>
            <p className="text-xs text-[var(--pq-on-surface-muted)]">
              Abre el enlace de recuperación o copia el token recibido para definir una nueva contraseña.
            </p>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setView('forgot-reset');
              }}
              className="w-full h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm shadow-sm hover:brightness-95 transition"
            >
              Ingresar token y nueva contraseña
            </button>
            <button
              type="button"
              onClick={backToLogin}
              className="text-xs font-semibold text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)] inline-flex items-center gap-1"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              Volver al inicio de sesión
            </button>
          </div>
        ) : view === 'forgot-reset' ? (
          <form onSubmit={handleResetPassword} noValidate className="space-y-4">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="reset-token">
                Token de recuperación
              </label>
              <div className="relative">
                <KeyRound
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="reset-token"
                  type="text"
                  aria-invalid={Boolean(resetForm.formState.errors.token)}
                  aria-describedby={resetForm.formState.errors.token ? 'reset-token-err' : undefined}
                  {...resetForm.register('token')}
                  placeholder="Pega aquí el token recibido"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-3.5 text-sm text-[var(--pq-on-surface)]"
                />
              </div>
              <FieldError id="reset-token-err" message={resetForm.formState.errors.token?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="reset-password">
                Nueva contraseña (mín. 12 caracteres)
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="reset-password"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  aria-invalid={Boolean(resetForm.formState.errors.password)}
                  aria-describedby={resetForm.formState.errors.password ? 'reset-password-err' : undefined}
                  {...resetForm.register('password')}
                  placeholder="••••••••••••"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-10 text-sm text-[var(--pq-on-surface)]"
                />
                <button
                  type="button"
                  onClick={() => setShowNewPassword((v) => !v)}
                  aria-label={showNewPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 rounded-lg text-[var(--pq-on-surface-muted)] hover:text-[var(--pq-on-surface)]"
                >
                  {showNewPassword ? (
                    <EyeOff className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Eye className="w-4 h-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              <FieldError id="reset-password-err" message={resetForm.formState.errors.password?.message} />
            </div>
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5" htmlFor="reset-confirm">
                Confirmar contraseña
              </label>
              <div className="relative">
                <Lock
                  className="w-4 h-4 text-[var(--pq-on-surface-muted)] absolute left-3.5 top-1/2 -translate-y-1/2"
                  aria-hidden="true"
                />
                <input
                  id="reset-confirm"
                  type={showNewPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  required
                  aria-invalid={Boolean(confirmError)}
                  aria-describedby={confirmError ? 'reset-confirm-err' : undefined}
                  value={confirmPassword}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value);
                    if (confirmError) setConfirmError(null);
                  }}
                  placeholder="••••••••••••"
                  className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] pl-10 pr-3.5 text-sm text-[var(--pq-on-surface)]"
                />
              </div>
              <FieldError id="reset-confirm-err" message={confirmError ?? undefined} />
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={backToLogin}
                className="h-11 px-4 rounded-xl border border-[var(--pq-border)] text-sm font-semibold flex items-center gap-1.5 hover:bg-[var(--pq-surface-1)]"
              >
                <ArrowLeft className="w-4 h-4" aria-hidden="true" />
                Volver
              </button>
              <button
                type="submit"
                disabled={resetForm.formState.isSubmitting}
                className="flex-1 h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm hover:brightness-95 disabled:opacity-60 transition"
              >
                {resetForm.formState.isSubmitting ? 'Guardando...' : 'Restablecer contraseña'}
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-4 text-center">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-[var(--pq-success-bg)] flex items-center justify-center text-[var(--pq-success-text)]">
              <CheckCircle2 className="w-6 h-6" aria-hidden="true" />
            </div>
            <p className="text-sm font-semibold text-[var(--pq-on-surface)]">
              Contraseña actualizada
            </p>
            <p className="text-xs text-[var(--pq-on-surface-muted)]">
              Ya puedes iniciar sesión con tu nueva contraseña.
            </p>
            <button
              type="button"
              onClick={backToLogin}
              className="w-full h-11 rounded-xl bg-[#ffc107] text-[#261a00] font-display font-bold text-sm shadow-sm hover:brightness-95 transition"
            >
              Ir a iniciar sesión
            </button>
          </div>
        )}

        <p className="text-center text-[11px] text-[var(--pq-on-surface-muted)]">
          Inversiones Dulsal Johanel C.A. · Sistema Operativo PanQueo
        </p>
      </div>
    </div>
  );
}
