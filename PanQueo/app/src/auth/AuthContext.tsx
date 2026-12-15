import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import type { ReactNode } from "react";
import { getItem, setItem, removeItem } from "../lib/utils/storage";
import { STORAGE_KEYS } from "../lib/utils/constants";
import apiClient from "../lib/api/client";
import type { ApiError } from "../lib/api/client";
import { ENDPOINTS } from "../lib/api/endpoints";

export interface AuthUser {
  id?: number;
  nombre?: string;
  email?: string;
  rol?: string;
  mfa_habilitado?: boolean;
  [key: string]: any;
}

export interface AuthContextValue {
  user: AuthUser | null;
  token: string | null;
  loading: boolean;
  isAuthenticated: boolean;
  login: (token: string, userData: AuthUser) => Promise<void>;
  logout: (skipServerRevoke?: boolean) => Promise<void>;
  updateUser: (userData: AuthUser) => Promise<void>;
}

// Endpoints de reautenticación o credenciales donde un 401 significa contraseña/código
// incorrecto, NO una sesión expirada.
const REAUTH_PATHS = [
  "/auth/cambiar-password",
  "/auth/mfa/iniciar",
  "/auth/mfa/desactivar",
  "/auth/cambiar-email",
  "/auth/login",
  "/auth/mfa/verificar",
  "/auth/logout",
];

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStoredAuth();
  }, []);

  const loadStoredAuth = async () => {
    try {
      const storedToken = await getItem<string>(STORAGE_KEYS.AUTH_TOKEN);
      const storedUser = await getItem<AuthUser>(STORAGE_KEYS.USER_DATA);
      if (storedToken) {
        // Configuramos el token y user localmente primero para el chequeo y fallback offline
        setToken(storedToken);
        if (storedUser) setUser(storedUser);

        // Verificamos vigencia con el backend
        const response = await apiClient.get("/api/auth/perfil", {
          headers: { Authorization: `Bearer ${storedToken}` },
        });

        setUser(response.data.data);
        await setItem(STORAGE_KEYS.USER_DATA, response.data.data);
      }
    } catch (err) {
      const apiErr = err as ApiError;
      console.warn("Sesión caducada o error de red en hydrate:", apiErr?.message);
      // Limpiamos si hay error 401
      if (apiErr?.status === 401) {
        setToken(null);
        setUser(null);
        await removeItem(STORAGE_KEYS.AUTH_TOKEN);
        await removeItem(STORAGE_KEYS.USER_DATA);
      }
    } finally {
      setLoading(false);
    }
  };

  const login = useCallback(async (newToken: string, userData: AuthUser) => {
    setToken(newToken);
    setUser(userData);
    await setItem(STORAGE_KEYS.AUTH_TOKEN, newToken);
    await setItem(STORAGE_KEYS.USER_DATA, userData);
  }, []);

  const logout = useCallback(async (skipServerRevoke = false) => {
    if (!skipServerRevoke) {
      try {
        const storedToken = await getItem<string>(STORAGE_KEYS.AUTH_TOKEN);
        if (storedToken) {
          await apiClient.post(ENDPOINTS.LOGOUT);
        }
      } catch {
        // Fallo silencioso si no hay red o la sesión ya expiró en servidor
      }
    }
    setToken(null);
    setUser(null);
    await removeItem(STORAGE_KEYS.AUTH_TOKEN);
    await removeItem(STORAGE_KEYS.USER_DATA);
  }, []);

  const updateUser = useCallback(async (userData: AuthUser) => {
    setUser(userData);
    await setItem(STORAGE_KEYS.USER_DATA, userData);
  }, []);

  // Interceptor para desloguear si otra petición da 401 por sesión inválida/expirada
  useEffect(() => {
    const interceptor = apiClient.interceptors.response.use(
      (response) => response,
      async (error: ApiError) => {
        if (error.status === 401) {
          const code = error.data?.code;
          const url = String(error.url || "");
          const isReauthError =
            code === "PASSWORD_INCORRECTA" ||
            REAUTH_PATHS.some((path) => url.includes(path));
          if (!isReauthError) {
            await logout(true);
          }
        }
        return Promise.reject(error);
      },
    );
    return () => apiClient.interceptors.response.eject(interceptor);
  }, [logout]);

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: !!token,
        login,
        logout,
        updateUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth debe usarse dentro de AuthProvider");
  }
  return context;
};
