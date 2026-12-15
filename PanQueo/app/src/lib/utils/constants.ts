import Constants from "expo-constants";
import { Platform } from "react-native";

export const APP_NAME = "PanQueo";

/**
 * Resuelve la URL base de la API automáticamente según el entorno:
 * 1. Web: usa el hostname del navegador o localhost.
 * 2. Dispositivo físico / Expo Go: usa la IP del host de Metro Bundler.
 * 3. Emulador Android: usa el alias 10.0.2.2 hacia el host de desarrollo.
 * 4. Fallback: extra.apiUrl o localhost:3000.
 */
export const getDefaultApiUrl = (): string => {
  const configuredUrl = Constants.expoConfig?.extra?.apiUrl;

  if (!__DEV__) {
    if (
      typeof configuredUrl === "string" &&
      /^https?:\/\//i.test(configuredUrl.trim()) &&
      !/^http:\/\/(localhost|127\.0\.0\.1|10\.0\.2\.2|192\.168\.|10\.)/i.test(
        configuredUrl.trim(),
      )
    ) {
      return configuredUrl.trim().replace(/\/+$/, "");
    }
    return "https://api.panqueo.com";
  }

  if (Platform.OS === "web") {
    if (typeof window !== "undefined" && window.location?.hostname) {
      return `http://${window.location.hostname}:3000`;
    }
    return "http://localhost:3000";
  }

  const constantsAny = Constants as unknown as {
    expoConfig?: { hostUri?: string };
    manifest2?: { extra?: { expoClient?: { hostUri?: string } } };
    manifest?: { debuggerHost?: string };
  };

  const hostUri =
    constantsAny.expoConfig?.hostUri ||
    constantsAny.manifest2?.extra?.expoClient?.hostUri ||
    constantsAny.manifest?.debuggerHost;

  if (hostUri) {
    const ip = hostUri.split(":")[0];
    if (ip && ip !== "localhost" && ip !== "127.0.0.1") {
      return `http://${ip}:3000`;
    }
  }

  if (Platform.OS === "android") {
    return "http://10.0.2.2:3000";
  }

  return (
    (typeof configuredUrl === "string" && configuredUrl.trim()) ||
    "http://localhost:3000"
  );
};

/**
 * Devuelve la fecha local (Venezuela UTC-4 / reloj del dispositivo) en formato YYYY-MM-DD
 * evitando el desfase de +1 día que produce toISOString() en horas de la noche.
 */
export const hoyLocalISO = (offsetDays = 0): string => {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  const pad = (n: number): string => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

/**
 * Parsea una fecha YYYY-MM-DD en zona horaria local (fin del día) para comparaciones
 * de vencimiento sin desfase UTC.
 */
export const parseFechaLocal = (fechaStr?: string | Date | null): Date | null => {
  if (!fechaStr) return null;
  const clean = String(fechaStr).slice(0, 10);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(clean);
  if (!match) return new Date(fechaStr);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]), 23, 59, 59, 999);
};

export const API_BASE_URL = getDefaultApiUrl();
export const TIMEOUT = 15000;

export const ESTADOS_PAGO = {
  PENDIENTE: "Pendiente",
  ABONADO: "Abonado",
  PAGADO: "Pagado",
} as const;

export const ESTADOS_ENTREGA = {
  POR_PREPARAR: "Por Preparar",
  EN_COCINA: "En Cocina",
  LISTO: "Listo",
  ENTREGADO: "Entregado",
} as const;

export const ESTADOS_LISTA_COMPRA = {
  BORRADOR: "Borrador",
  EN_PROGRESO: "En Progreso",
  COMPLETADA: "Completada",
} as const;

export const STORAGE_KEYS = {
  AUTH_TOKEN: "@panqueo/auth_token",
  USER_DATA: "@panqueo/user_data",
  OFFLINE_QUEUE: "@panqueo/offline_queue",
  LAST_SYNC: "@panqueo/last_sync",
  CURRENCY: "@panqueo/currency",
  API_URL: "@panqueo/api_url",
  THEME_MODE: "@panqueo/theme_mode",
  LAST_BCV_RATE: "@panqueo/last_bcv_rate",
  LAST_BCV_RATE_EUR: "@panqueo/last_bcv_rate_eur",
  TASA_BASE: "@panqueo/tasa_base",
} as const;

export const ALERTA_VENCIMIENTO_DIAS = 7;
export const MARGEN_GANANCIA_MINIMO = 0.2;
export const ANOMALIA_CONSUMO_MAX = 0.2;
