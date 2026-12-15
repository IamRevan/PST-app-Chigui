import { useCurrency } from '../../context/CurrencyContext';

interface MoneyDisplayProps {
  usd: number | string | null | undefined;
  inline?: boolean;
  className?: string;
  bsClassName?: string;
}

export function MoneyDisplay({ usd, inline = false, className = '', bsClassName = '' }: MoneyDisplayProps) {
  const { mode, tasaTrabajo, fmtBs } = useCurrency();
  const n = typeof usd === 'number' ? usd : parseFloat(String(usd ?? 0));
  const safe = Number.isFinite(n) ? n : 0;

  if (mode === 'usd' || !tasaTrabajo) {
    return <span className={`pq-num ${className}`}>$ {safe.toFixed(2)}</span>;
  }

  if (mode === 'bs') {
    return <span className={`pq-num ${className}`}>{fmtBs(safe)}</span>;
  }

  if (inline) {
    return (
      <span className={`pq-num inline-flex items-baseline gap-1.5 flex-wrap ${className}`}>
        <span>$ {safe.toFixed(2)}</span>
        <span className={`text-[11px] font-medium text-[var(--pq-on-surface-muted)] ${bsClassName}`}>
          {fmtBs(safe)}
        </span>
      </span>
    );
  }

  return (
    <span className={`pq-num inline-flex flex-col leading-tight ${className}`}>
      <span>$ {safe.toFixed(2)}</span>
      <span className={`text-[11px] font-medium text-[var(--pq-on-surface-muted)] ${bsClassName}`}>
        {fmtBs(safe)}
      </span>
    </span>
  );
}

export function formatOriginalCurrency(val: number | string | null | undefined, moneda = 'USD'): string {
  const num = typeof val === 'number' ? val : parseFloat(String(val ?? 0));
  const safe = Number.isFinite(num) ? num : 0;
  const upper = moneda.toUpperCase();
  if (upper === 'BS' || upper === 'VES') {
    return `${safe.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`;
  }
  if (upper === 'EUR') {
    return `€ ${safe.toFixed(2)}`;
  }
  return `$ ${safe.toFixed(2)}`;
}
