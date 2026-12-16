import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useMemo,
} from "react";
import type { ReactNode } from "react";
import { AppState } from "react-native";
import { getItem, setItem } from "../utils/storage";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import { STORAGE_KEYS } from "../utils/constants";
import { useAuth } from "../../auth/AuthContext";

import {
  formatBsFromUsd,
  formatDual as formatDualShared,
  formatMoney,
  formatUsd,
  toFiniteNumber,
} from "@panqueo/shared";
import type { CurrencyMode, NumericLike, TasaBase } from "@panqueo/shared";

export type { CurrencyMode, NumericLike, TasaBase } from "@panqueo/shared";
export {
  convertBsToUsd,
  convertUsdToBs,
  formatBsAmount,
  formatBsFromUsd,
  formatDual as formatDualAmount,
  formatMoney,
  formatOriginalCurrency,
  formatRate,
  formatUsd,
  parsePositiveNumber,
  toFiniteNumber,
} from "@panqueo/shared";

export interface TasaMeta {
  fuente: string | null;
  fechaValor: string | null;
  sincronizadoEn: string | null;
  automatico: boolean;
}

export interface CurrencyFormatOptions {
  forceMode?: CurrencyMode;
}

export interface CurrencyContextValue {
  currency: CurrencyMode;
  mode: CurrencyMode;
  tasa: number | null;
  tasaEur: number | null;
  tasaBase: TasaBase;
  tasaTrabajo: number | null;
  monedaTrabajo: "USD" | "EUR";
  tasaMeta: TasaMeta | null;
  setCurrency: (c: string) => Promise<void>;
  setTasaBase: (base: TasaBase) => Promise<void>;
  toggleCurrency: () => Promise<CurrencyMode>;
  registrarTasa: (
    nuevoValor: NumericLike,
    fuente?: string,
    nuevoValorEur?: NumericLike,
  ) => Promise<void>;
  sincronizarTasa: () => Promise<{ usd: number | null; eur: number | null; meta?: any }>;
  refreshTasa: () => Promise<void> | void;
  format: (monto: NumericLike, options?: CurrencyFormatOptions) => string;
  formatUSD: (usd: NumericLike) => string;
  formatBs: (usd: NumericLike) => string;
  formatDual: (usd: NumericLike) => string;
}

const parseNum = (value: unknown): number => toFiniteNumber(value as NumericLike);

/**
 * Contexto global de moneda bimonetaria PanQueo:
 * - Modos: 'dual' (muestra USD y Bs juntos), 'usd' ($), 'bs' (Bs. Digitales / VES)
 * - Tasa BCV obtenida de GET /api/finanzas/tasas/actual con persistencia offline.
 * - Permite registrar nueva tasa oficial vía POST /api/finanzas/tasas.
 */
const CurrencyContext = createContext<CurrencyContextValue | null>(null);

export const MODES: CurrencyMode[] = ["dual", "usd", "bs"];
export const MODE_LABELS: Record<CurrencyMode, string> = {
  dual: "Dual (Bs / $)",
  usd: "Dólares ($)",
  bs: "Bolívares (Bs.)",
};

export const CurrencyProvider = ({ children }: { children: ReactNode }) => {
  const [currency, setCurrency] = useState<CurrencyMode>("dual");
  const [tasa, setTasa] = useState<number | null>(null); // valor_bs_por_usd
  const [tasaEur, setTasaEur] = useState<number | null>(null); // valor_bs_por_eur
  // Tasa con la que se calculan los bolívares: 'usd' | 'eur'
  const [tasaBase, setTasaBaseState] = useState<TasaBase>("usd");
  const [tasaMeta, setTasaMeta] = useState<TasaMeta | null>(null); // fuente, fecha valor, última sync

  /** Tasa activa para convertir a bolívares. */
  // Si la tasa elegida no está cargada aún, se usa la otra para no dejar los montos en cero.
  const tasaBaseEfectiva: TasaBase =
    tasaBase === "eur" && !Number.isFinite(parseNum(tasaEur)) && Number.isFinite(parseNum(tasa))
      ? "usd"
      : tasaBase === "usd" && !Number.isFinite(parseNum(tasa)) && Number.isFinite(parseNum(tasaEur))
        ? "eur"
        : tasaBase;
  const tasaTrabajo = useMemo(
    () => (tasaBaseEfectiva === "eur" ? tasaEur : tasa),
    [tasaBaseEfectiva, tasa, tasaEur],
  );
  const monedaTrabajo: "USD" | "EUR" = tasaBaseEfectiva === "eur" ? "EUR" : "USD";

  const { isAuthenticated, token } = useAuth();

  const fetchTasa = useCallback(async () => {
    try {
      // Evita el 304 (ETag) de Express: si no, la respuesta llega sin cuerpo y la app queda "sin tasa".
      const res = await apiClient.get(ENDPOINTS.TASAS_ACTUAL, {
        params: { _: Date.now() },
        headers: { "Cache-Control": "no-cache", Pragma: "no-cache" },
      });
      const data = res.data?.data ?? res.data;
      const valor = data?.valor_bs_por_usd;
      // Respuesta vacía (p. ej. 304 sin cuerpo): se usa la caché local.
      if (valor == null && data?.valor_bs_por_eur == null) {
        throw new Error("Respuesta de tasas vacía");
      }
      if (valor != null && Number.isFinite(parseNum(valor))) {
        const numValor = parseNum(valor);
        setTasa(numValor);
        await setItem(STORAGE_KEYS.LAST_BCV_RATE, String(numValor));
      }
      const valorEur = data?.valor_bs_por_eur;
      if (valorEur != null && Number.isFinite(parseNum(valorEur))) {
        const numEur = parseNum(valorEur);
        setTasaEur(numEur);
        await setItem(STORAGE_KEYS.LAST_BCV_RATE_EUR, String(numEur));
      }
      setTasaMeta({
        fuente: data?.fuente_referencia || null,
        fechaValor: data?.fecha_valor || null,
        sincronizadoEn: data?.sincronizado_en || null,
        automatico: !!data?.automatico,
      });
    } catch {
      // Si la API falla, recuperar últimas tasas guardadas
      try {
        const cachedTasa = await getItem<string>(STORAGE_KEYS.LAST_BCV_RATE);
        if (cachedTasa && Number.isFinite(parseNum(cachedTasa))) {
          setTasa(parseNum(cachedTasa));
        }
        const cachedEur = await getItem<string>(STORAGE_KEYS.LAST_BCV_RATE_EUR);
        if (cachedEur && Number.isFinite(parseNum(cachedEur))) {
          setTasaEur(parseNum(cachedEur));
        }
      } catch {}
    }
  }, []);

  // Preferencias locales y últimas tasas guardadas (sirven sin conexión).
  useEffect(() => {
    (async () => {
      try {
        const stored = await getItem<string>(STORAGE_KEYS.CURRENCY);
        if (stored === "dual" || stored === "usd" || stored === "bs") {
          setCurrency(stored);
        } else if (stored === "USD") {
          setCurrency("usd");
        } else if (stored === "Bs") {
          setCurrency("bs");
        }
      } catch {
        // default dual
      }

      try {
        const storedBase = await getItem<string>(STORAGE_KEYS.TASA_BASE);
        if (storedBase === "eur" || storedBase === "usd") {
          setTasaBaseState(storedBase);
        }
      } catch {
        // default usd
      }

      try {
        const cachedTasa = await getItem<string>(STORAGE_KEYS.LAST_BCV_RATE);
        if (cachedTasa && Number.isFinite(parseNum(cachedTasa))) {
          setTasa(parseNum(cachedTasa));
        }
        const cachedEur = await getItem<string>(STORAGE_KEYS.LAST_BCV_RATE_EUR);
        if (cachedEur && Number.isFinite(parseNum(cachedEur))) {
          setTasaEur(parseNum(cachedEur));
        }
      } catch {
        // sin caché
      }
    })();
  }, []);

  // La tasa exige sesión iniciada: se pide al entrar, cada 10 min y al volver a la app.
  useEffect(() => {
    if (!isAuthenticated) return undefined;
    fetchTasa();
    const timer = setInterval(() => fetchTasa(), 10 * 60 * 1000);
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") fetchTasa();
    });
    return () => {
      clearInterval(timer);
      sub.remove();
    };
  }, [isAuthenticated, token, fetchTasa]);

  const changeCurrency = useCallback(async (c: string) => {
    const val = c.toLowerCase() as CurrencyMode;
    setCurrency(val);
    try {
      await setItem(STORAGE_KEYS.CURRENCY, val);
    } catch {}
  }, []);

  /** Elige la tasa con la que se calculan los bolívares (USD o EUR). */
  const setTasaBase = useCallback(
    async (base: TasaBase) => {
      if (base !== "usd" && base !== "eur") return;
      const disponible = base === "eur" ? tasaEur : tasa;
      if (!Number.isFinite(parseNum(disponible))) {
        throw new Error(
          `La tasa del ${base === "eur" ? "euro" : "dólar"} todavía no está disponible`,
        );
      }
      setTasaBaseState(base);
      try {
        await setItem(STORAGE_KEYS.TASA_BASE, base);
      } catch {}
    },
    [tasa, tasaEur],
  );

  const toggleCurrency = useCallback(async () => {
    const currentIndex = MODES.indexOf(currency);
    const nextIndex = (currentIndex + 1) % MODES.length;
    const nextMode = MODES[nextIndex];
    await changeCurrency(nextMode);
    return nextMode;
  }, [currency, changeCurrency]);

  const registrarTasa = useCallback(
    async (
      nuevoValor: NumericLike,
      fuente = "BCV Oficial",
      nuevoValorEur: NumericLike = null,
    ) => {
      const num = parseNum(nuevoValor);
      if (!Number.isFinite(num) || num <= 0) {
        throw new Error("El valor de la tasa debe ser un número positivo");
      }
      const eur =
        nuevoValorEur === null || nuevoValorEur === undefined || nuevoValorEur === ""
          ? null
          : parseNum(nuevoValorEur);
      if (eur !== null && (!Number.isFinite(eur) || eur <= 0)) {
        throw new Error("El valor de la tasa EUR debe ser un número positivo");
      }

      await apiClient.post(ENDPOINTS.TASAS, {
        valor_bs_por_usd: num,
        valor_bs_por_eur: eur,
        fuente_referencia: fuente,
      });

      setTasa(num);
      if (eur !== null) setTasaEur(eur);
      setTasaMeta({ fuente, fechaValor: null, sincronizadoEn: null, automatico: false });
      await setItem(STORAGE_KEYS.LAST_BCV_RATE, String(num));
      if (eur !== null) await setItem(STORAGE_KEYS.LAST_BCV_RATE_EUR, String(eur));
    },
    [],
  );

  /** Fuerza una sincronización contra el BCV (USD + EUR). */
  const sincronizarTasa = useCallback(async () => {
    const res = await apiClient.post(ENDPOINTS.TASAS_SINCRONIZAR, { forzar: true });
    const data = res.data?.data ?? res.data;

    const usd = parseNum(data?.valor_bs_por_usd);
    if (Number.isFinite(usd)) {
      setTasa(usd);
      await setItem(STORAGE_KEYS.LAST_BCV_RATE, String(usd));
    }
    const eur = parseNum(data?.valor_bs_por_eur);
    if (Number.isFinite(eur)) {
      setTasaEur(eur);
      await setItem(STORAGE_KEYS.LAST_BCV_RATE_EUR, String(eur));
    }
    setTasaMeta({
      fuente: data?.fuente_referencia || "BCV (auto)",
      fechaValor: data?.fecha_valor || null,
      sincronizadoEn: data?.sincronizado_en || new Date().toISOString(),
      automatico: true,
    });

    return { usd, eur, meta: res.data?.meta };
  }, []);

  const formatUSD = useCallback((usd: NumericLike) => formatUsd(usd), []);

  const formatBs = useCallback(
    (usd: NumericLike) => formatBsFromUsd(usd, tasaTrabajo),
    [tasaTrabajo],
  );

  const formatDual = useCallback(
    (usd: NumericLike) => formatDualShared(usd, tasaTrabajo),
    [tasaTrabajo],
  );

  const format = useCallback(
    (monto: NumericLike, options: CurrencyFormatOptions = {}) => {
      const { forceMode } = options;
      const activeMode = forceMode || currency;
      return formatMoney(monto, tasaTrabajo, activeMode);
    },
    [currency, tasaTrabajo],
  );

  return (
    <CurrencyContext.Provider
      value={{
        currency,
        mode: currency,
        tasa,
        tasaEur,
        tasaBase,
        tasaTrabajo,
        monedaTrabajo,
        tasaMeta,
        setCurrency: changeCurrency,
        setTasaBase,
        toggleCurrency,
        registrarTasa,
        sincronizarTasa,
        refreshTasa: fetchTasa,
        format,
        formatUSD,
        formatBs,
        formatDual,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
};

export const useCurrency = (): CurrencyContextValue => {
  const ctx = useContext(CurrencyContext);
  return (
    ctx || {
      currency: "dual",
      mode: "dual",
      tasa: null,
      tasaEur: null,
      tasaBase: "usd",
      tasaTrabajo: null,
      monedaTrabajo: "USD",
      tasaMeta: null,
      setCurrency: async () => {},
      setTasaBase: async () => {},
      toggleCurrency: async () => "dual",
      registrarTasa: async () => {},
      sincronizarTasa: async () => ({ usd: null, eur: null }),
      refreshTasa: () => {},
      format: (monto: NumericLike) => formatMoney(monto, null, "usd"),
      formatUSD: (monto: NumericLike) => formatUsd(monto),
      formatBs: (monto: NumericLike) => formatBsFromUsd(monto, null),
      formatDual: (monto: NumericLike) => formatDualShared(monto, null),
    }
  );
};
