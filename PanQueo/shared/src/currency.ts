export type CurrencyMode = 'dual' | 'usd' | 'bs';
export type TasaBase = 'usd' | 'eur';
export type NumericLike = number | string | null | undefined;

export function parsePositiveNumber(val: NumericLike): number | null {
  if (val === null || val === undefined || val === '') return null;
  const n = typeof val === 'number' ? val : parseFloat(String(val));
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function toFiniteNumber(val: NumericLike, fallback = 0): number {
  if (val === null || val === undefined || val === '') return fallback;
  const n = typeof val === 'number' ? val : parseFloat(String(val));
  return Number.isFinite(n) ? n : fallback;
}

export function convertUsdToBs(usd: NumericLike, tasa: NumericLike): number | null {
  const amount = toFiniteNumber(usd, NaN);
  const rate = parsePositiveNumber(tasa);
  if (!Number.isFinite(amount) || rate === null) return null;
  return amount * rate;
}

export function convertBsToUsd(bs: NumericLike, tasa: NumericLike): number | null {
  const amount = toFiniteNumber(bs, NaN);
  const rate = parsePositiveNumber(tasa);
  if (!Number.isFinite(amount) || rate === null) return null;
  return amount / rate;
}

export function formatUsd(usd: NumericLike): string {
  const safe = toFiniteNumber(usd, 0);
  const formatted = safe.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `$ ${formatted}`;
}

export function formatBsAmount(bs: NumericLike): string {
  const safe = toFiniteNumber(bs, 0);
  const formatted = safe.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `${formatted} Bs.`;
}

export function formatBsFromUsd(usd: NumericLike, tasa: NumericLike): string {
  const safe = toFiniteNumber(usd, 0);
  const rate = parsePositiveNumber(tasa);
  if (rate === null) {
    return `${formatUsd(safe)} (sin tasa)`;
  }
  return formatBsAmount(safe * rate);
}

export function formatRate(val: NumericLike): string {
  const n = parsePositiveNumber(val);
  if (n === null) return '—';
  return n.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatDual(usd: NumericLike, tasa: NumericLike): string {
  const safe = toFiniteNumber(usd, NaN);
  if (!Number.isFinite(safe)) return '—';
  const usdStr = formatUsd(safe);
  const rate = parsePositiveNumber(tasa);
  if (rate === null) return `${usdStr} (sin tasa)`;
  return `${usdStr} · ${formatBsAmount(safe * rate)}`;
}

export function formatMoney(
  usd: NumericLike,
  tasa: NumericLike,
  mode: CurrencyMode = 'dual',
): string {
  if (mode === 'bs') {
    return formatBsFromUsd(usd, tasa);
  }
  if (mode === 'usd') {
    return formatUsd(usd);
  }
  return formatDual(usd, tasa);
}

export function formatOriginalCurrency(val: NumericLike, moneda = 'USD'): string {
  const safe = toFiniteNumber(val, 0);
  const upper = moneda.toUpperCase();
  if (upper === 'BS' || upper === 'VES') {
    return formatBsAmount(safe);
  }
  if (upper === 'EUR') {
    const formatted = safe.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    });
    return `€ ${formatted}`;
  }
  return formatUsd(safe);
}
