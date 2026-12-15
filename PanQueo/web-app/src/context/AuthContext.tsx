import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiFetch, setUnauthorizedHandler } from '../lib/api';
import type { User, UserRole } from '../lib/types';

interface LoginResponseData {
  user?: User;
  mfa_token?: string;
}

interface AuthContextValue {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  pendingMfaToken: string | null;
  authNotice: string | null;
  clearAuthNotice: () => void;
  login: (email: string, password: string) => Promise<{ mfaRequired: boolean }>;
  verifyMfa: (code: string) => Promise<void>;
  cancelMfa: () => void;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  hasRole: (...roles: UserRole[]) => boolean;
  esAdminODev: boolean;
  puedeGestionarCatalogo: boolean;
  puedeCobrarPedido: boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [pendingMfaToken, setPendingMfaToken] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  const clearSessionLocal = useCallback(
    (notice?: string) => {
      setUser(null);
      setPendingMfaToken(null);
      queryClient.clear();
      if (notice) setAuthNotice(notice);
    },
    [queryClient],
  );

  useEffect(() => {
    setUnauthorizedHandler((code) => {
      clearSessionLocal(
        code === 'SESION_REVOCADA'
          ? 'Tu sesión fue cerrada. Inicia sesión de nuevo.'
          : 'Sesión expirada. Por favor, inicia sesión de nuevo.',
      );
    });
    return () => setUnauthorizedHandler(null);
  }, [clearSessionLocal]);

  const refreshProfile = useCallback(async () => {
    const res = await apiFetch<User>('/auth/perfil', { skipAuthRedirect: true });
    if (res.data) setUser(res.data);
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await apiFetch<User>('/auth/perfil', { skipAuthRedirect: true });
        if (active && res.data) {
          setUser(res.data);
        }
      } catch {
        if (active) setUser(null);
      } finally {
        if (active) setIsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setAuthNotice(null);
    const res = await apiFetch<LoginResponseData>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email: email.trim(), password }),
      skipAuthRedirect: true,
    });

    if (res.status === 'mfa_required' || res.code === 'MFA_REQUERIDO') {
      setPendingMfaToken(res.data?.mfa_token ?? null);
      return { mfaRequired: true };
    }

    if (res.data?.user) {
      setUser(res.data.user);
      setPendingMfaToken(null);
    }
    return { mfaRequired: false };
  }, []);

  const verifyMfa = useCallback(
    async (code: string) => {
      if (!pendingMfaToken) {
        throw new Error('La verificación expiró. Inicia sesión de nuevo.');
      }
      const res = await apiFetch<LoginResponseData>('/auth/mfa/verificar', {
        method: 'POST',
        body: JSON.stringify({ mfa_token: pendingMfaToken, code: code.trim() }),
        skipAuthRedirect: true,
      });
      if (res.data?.user) {
        setUser(res.data.user);
      }
      setPendingMfaToken(null);
    },
    [pendingMfaToken],
  );

  const cancelMfa = useCallback(() => {
    setPendingMfaToken(null);
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiFetch('/auth/logout', { method: 'POST', skipAuthRedirect: true });
    } catch {
      // Limpia sesión local incluso si la red falló
    } finally {
      clearSessionLocal('Sesión cerrada correctamente.');
    }
  }, [clearSessionLocal]);

  const hasRole = useCallback(
    (...roles: UserRole[]) => Boolean(user && roles.includes(user.rol)),
    [user],
  );

  const esAdminODev = Boolean(user && (user.rol === 'admin' || user.rol === 'desarrollador'));
  const puedeGestionarCatalogo = Boolean(
    user && (user.rol === 'admin' || user.rol === 'desarrollador' || user.rol === 'cocinero'),
  );
  const puedeCobrarPedido = Boolean(
    user && (user.rol === 'admin' || user.rol === 'desarrollador' || user.rol === 'vendedor'),
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isLoading,
        pendingMfaToken,
        authNotice,
        clearAuthNotice: () => setAuthNotice(null),
        login,
        verifyMfa,
        cancelMfa,
        logout,
        refreshProfile,
        hasRole,
        esAdminODev,
        puedeGestionarCatalogo,
        puedeCobrarPedido,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}
