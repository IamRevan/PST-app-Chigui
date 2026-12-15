import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { TasaCambio } from '../lib/types';

export type CurrencyMode = 'dual' | 'usd' | 'bs';
export type TasaBase = 'usd' | 'eur';

export interface TasaMeta {
  fuente: string | null;
  fechaValor: string | null;
  sincronizadoEn: string | null;
}

interface CurrencyContextValue {
  mode: CurrencyMode;
  tasaBase: TasaBase;
  rateUsd: number | null;
  rateEur: number | null;
  tasaTrabajo: number | null;
  monedaTrabajo: 'USD' | 'EUR';
  meta: TasaMeta;
  loading: boolean;
  setMode: (mode: CurrencyMode) => void;
  cycleMode: () => void;
  setTasaBase: (base: TasaBase) => void;
  refreshTasa: () => Promise<void>;
  syncBcv: () => Promise<{ respaldo?: boolean }>;
  saveManualRate: (usd: number, eur: number | null) => Promise<void>;
  fmtRate: (val: number | string | null | undefined) => string;
  fmtBs: (usd: number | string | null | undefined) => string;
  fmtMoney: (usd: number | string | null | undefined) => string;
}

const CurrencyContext = createContext<CurrencyContextValue | null>(null);

const MODE_ORDER: CurrencyMode[] = ['dual', 'usd', 'bs'];

function parseNum(val: string | number | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : parseFloat(val);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function CurrencyProvider({
  children,
  enabled,
}: {
  children: React.ReactNode;
  enabled: boolean;
}) {
  const [mode, setModeState] = useState<CurrencyMode>(() => {
    const saved = localStorage.getItem('PQ_CUR_MODE') as CurrencyMode | null;
    return saved && MODE_ORDER.includes(saved) ? saved : 'dual';
  });

  const [tasaBase, setTasaBaseState] = useState<TasaBase>(() =>
    localStorage.getItem('PQ_TASA_BASE') === 'eur' ? 'eur' : 'usd',
  );

  const [rateUsd, setRateUsd] = useState<number | null>(() =>
    parseNum(localStorage.getItem('PQ_RATE')),
  );
  const [rateEur, setRateEur] = useState<number | null>(() =>
    parseNum(localStorage.getItem('PQ_RATE_EUR')),
  );
  const [meta, setMeta] = useState<TasaMeta>(() => ({
    fuente: localStorage.getItem('PQ_RATE_FUENTE'),
    fechaValor: localStorage.getItem('PQ_RATE_FECHA'),
    sincronizadoEn: localStorage.getItem('PQ_RATE_SYNC'),
  }));
  const [loading, setLoading] = useState(false);

  const applyRates = useCallback((datos?: TasaCambio | null) => {
    if (!datos) return;
    const nextUsd = parseNum(datos.valor_bs_por_usd);
    const nextEur = parseNum(datos.valor_bs_por_eur);
    if (nextUsd !== null) {
      setRateUsd(nextUsd);
      localStorage.setItem('PQ_RATE', String(nextUsd));
    }
    if (nextEur !== null) {
      setRateEur(nextEur);
      localStorage.setItem('PQ_RATE_EUR', String(nextEur));
    }
    setMeta((prev) => {
      const next: TasaMeta = {
        fuente: datos.fuente_referencia ?? prev.fuente,
        fechaValor: datos.fecha_valor ?? prev.fechaValor,
        sincronizadoEn:
          datos.sincronizado_en !== undefined ? datos.sincronizado_en : prev.sincronizadoEn,
      };
      if (next.fuente) localStorage.setItem('PQ_RATE_FUENTE', next.fuente);
      if (next.fechaValor) localStorage.setItem('PQ_RATE_FECHA', next.fechaValor);
      if (next.sincronizadoEn) localStorage.setItem('PQ_RATE_SYNC', next.sincronizadoEn);
      else localStorage.removeItem('PQ_RATE_SYNC');
      return next;
    });
    if (nextUsd !== null && nextEur === null) {
      setTasaBaseState((curr) => (curr === 'eur' ? 'usd' : curr));
    }
  }, []);

  const refreshTasa = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    try {
      const res = await apiFetch<TasaCambio>('/finanzas/tasas/actual');
      if (res.data) applyRates(res.data);
    } catch {
      // Silencio si aún no hay tasa o sin conexión
    } finally {
      setLoading(false);
    }
  }, [enabled, applyRates]);

  useEffect(() => {
    if (!enabled) return;
    void refreshTasa();
    const id = window.setInterval(() => {
      void refreshTasa();
    }, 10 * 60 * 1000);
    return () => window.clearInterval(id);
  }, [enabled, refreshTasa]);

  const setMode = useCallback((next: CurrencyMode) => {
    if (!MODE_ORDER.includes(next)) return;
    setModeState(next);
    localStorage.setItem('PQ_CUR_MODE', next);
  }, []);

  const cycleMode = useCallback(() => {
    setModeState((prev) => {
      const next = MODE_ORDER[(MODE_ORDER.indexOf(prev) + 1) % MODE_ORDER.length];
      localStorage.setItem('PQ_CUR_MODE', next);
      return next;
    });
  }, []);

  const setTasaBase = useCallback((base: TasaBase) => {
    setTasaBaseState(base);
    localStorage.setItem('PQ_TASA_BASE', base);
  }, []);

  const syncBcv = useCallback(async () => {
    const res = await apiFetch<TasaCambio>('/finanzas/tasas/sincronizar', {
      method: 'POST',
      body: JSON.stringify({ forzar: true }),
    });
    if (res.data) {
      applyRates({
        ...res.data,
        sincronizado_en: res.data.sincronizado_en || new Date().toISOString(),
      });
    }
    return { respaldo: Boolean(res.meta?.respaldo) };
  }, [applyRates]);

  const saveManualRate = useCallback(
    async (usd: number, eur: number | null) => {
      const res = await apiFetch<TasaCambio>('/finanzas/tasas', {
        method: 'POST',
        body: JSON.stringify({
          valor_bs_por_usd: usd,
          valor_bs_por_eur: eur,
          fuente_referencia: 'Manual',
        }),
      });
      applyRates(
        res.data || {
          valor_bs_por_usd: usd,
          valor_bs_por_eur: eur,
          fuente_referencia: 'Manual',
          sincronizado_en: null,
        },
      );
      setMeta((prev) => {
        localStorage.removeItem('PQ_RATE_SYNC');
        return { ...prev, sincronizadoEn: null };
      });
    },
    [applyRates],
  );

  const tasaTrabajo = tasaBase === 'eur' ? (rateEur ?? rateUsd) : (rateUsd ?? rateEur);
  const monedaTrabajo: 'USD' | 'EUR' = tasaBase === 'eur' && rateEur ? 'EUR' : 'USD';

  const fmtRate = useCallback((val: number | string | null | undefined) => {
    const n = parseNum(val);
    if (n === null) return '—';
    return n.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }, []);

  const fmtBs = useCallback(
    (usd: number | string | null | undefined) => {
      const n = typeof usd === 'number' ? usd : parseFloat(String(usd ?? 0));
      const safe = Number.isFinite(n) ? n : 0;
      if (!tasaTrabajo || tasaTrabajo <= 0) {
        return `$ ${safe.toFixed(2)} (sin tasa)`;
      }
      const bs = safe * tasaTrabajo;
      return `${bs.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`;
    },
    [tasaTrabajo],
  );

  const fmtMoney = useCallback(
    (usd: number | string | null | undefined) => {
      const n = typeof usd === 'number' ? usd : parseFloat(String(usd ?? 0));
      const safe = Number.isFinite(n) ? n : 0;
      if (mode === 'bs') {
        return tasaTrabajo ? fmtBs(safe) : `$ ${safe.toFixed(2)} (sin tasa)`;
      }
      return `$ ${safe.toFixed(2)}`;
    },
    [mode, tasaTrabajo, fmtBs],
  );

  return (
    <CurrencyContext.Provider
      value={{
        mode,
        tasaBase,
        rateUsd,
        rateEur,
        tasaTrabajo,
        monedaTrabajo,
        meta,
        loading,
        setMode,
        cycleMode,
        setTasaBase,
        refreshTasa,
        syncBcv,
        saveManualRate,
        fmtRate,
        fmtBs,
        fmtMoney,
      }}
    >
      {children}
    </CurrencyContext.Provider>
  );
}

export function useCurrency(): CurrencyContextValue {
  const ctx = useContext(CurrencyContext);
  if (!ctx) throw new Error('useCurrency debe usarse dentro de CurrencyProvider');
  return ctx;
}
