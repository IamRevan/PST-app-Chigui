import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
} from "react";
import { getItem, setItem, removeItem } from "../lib/utils/storage";
import { STORAGE_KEYS } from "../lib/utils/constants";
import apiClient from "../lib/api/client";
import { ENDPOINTS } from "../lib/api/endpoints";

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

const AuthContext = createContext(null);

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadStoredAuth();
  }, []);

  const loadStoredAuth = async () => {
    try {
      const storedToken = await getItem(STORAGE_KEYS.AUTH_TOKEN);
      const storedUser = await getItem(STORAGE_KEYS.USER_DATA);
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
      console.warn("Sesión caducada o error de red en hydrate:", err.message);
      // Limpiamos si hay error 401
      if (err.status === 401) {
        setToken(null);
        setUser(null);
        await removeItem(STORAGE_KEYS.AUTH_TOKEN);
        await removeItem(STORAGE_KEYS.USER_DATA);
      }
    } finally {
      setLoading(false);
    }
  };

  const login = useCallback(async (token, userData) => {
    setToken(token);
    setUser(userData);
    await setItem(STORAGE_KEYS.AUTH_TOKEN, token);
    await setItem(STORAGE_KEYS.USER_DATA, userData);
  }, []);

  const logout = useCallback(async (skipServerRevoke = false) => {
    if (!skipServerRevoke) {
      try {
        const storedToken = await getItem(STORAGE_KEYS.AUTH_TOKEN);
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

  const updateUser = useCallback(async (userData) => {
    setUser(userData);
    await setItem(STORAGE_KEYS.USER_DATA, userData);
  }, []);

  // Interceptor para desloguear si otra petición da 401 por sesión inválida/expirada
  useEffect(() => {
    const interceptor = apiClient.interceptors.response.use(
      (response) => response,
      async (error) => {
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

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth debe usarse dentro de AuthProvider");
  }
  return context;
};
