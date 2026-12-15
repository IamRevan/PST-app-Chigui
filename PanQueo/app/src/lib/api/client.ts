import axios from "axios";
import type { AxiosError, AxiosResponse } from "axios";
import { API_BASE_URL, TIMEOUT, STORAGE_KEYS } from "../utils/constants";
import { getItem } from "../utils/storage";

declare module "axios" {
  export interface AxiosRequestConfig {
    skipStoredBaseUrl?: boolean;
  }
}

export interface ApiError {
  message: string;
  status?: number;
  data?: any;
  response?: AxiosResponse;
  url?: string;
  isNetworkError: boolean;
}

const apiClient = axios.create({
  baseURL: API_BASE_URL,
  timeout: TIMEOUT,
  headers: {
    "Content-Type": "application/json",
    // El backend identifica a la app nativa para devolver un Bearer en el cuerpo
    // en lugar de intentar emitir cookies de sesión.
    "X-Client-Type": "mobile",
  },
});

apiClient.interceptors.request.use(
  async (config) => {
    // Si la petición pasó un baseURL explícito (ej. "Probar conexión") o pidió omitir
    // la URL guardada, se respeta sin sobrescribirlo desde AsyncStorage.
    const defaultBase = API_BASE_URL.replace(/\/+$/, "");
    const explicitBase =
      config.baseURL && config.baseURL.replace(/\/+$/, "") !== defaultBase
        ? config.baseURL.trim().replace(/\/+$/, "")
        : null;

    let base: string;
    if (config.skipStoredBaseUrl || explicitBase) {
      base = (config.baseURL || API_BASE_URL).trim().replace(/\/+$/, "");
    } else {
      const customUrl = await getItem<string>(STORAGE_KEYS.API_URL);
      base =
        customUrl && typeof customUrl === "string" && customUrl.trim()
          ? customUrl.trim().replace(/\/+$/, "")
          : defaultBase;
    }

    config.baseURL = base;

    // Normalizar duplicación de prefijo /api si base ya lo incluye
    if (config.url) {
      if (base.endsWith("/api") && config.url.startsWith("/api/")) {
        config.url = config.url.replace(/^\/api/, "");
      }
    }

    const token = await getItem<string>(STORAGE_KEYS.AUTH_TOKEN);
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error),
);

apiClient.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ message?: string }>) => {
    let message = error.response?.data?.message;
    if (!message) {
      if (error.code === "ECONNABORTED") {
        message = "Tiempo de espera agotado. Revisa tu conexión.";
      } else if (error.message === "Network Error") {
        message = "Error de red: no se pudo conectar con el servidor.";
      } else {
        message = error.message || "Error de conexión";
      }
    }

    const apiError: ApiError = {
      message,
      status: error.response?.status,
      data: error.response?.data,
      response: error.response,
      url: error.config?.url,
      isNetworkError: !error.response,
    };

    return Promise.reject(apiError);
  },
);

export default apiClient;
