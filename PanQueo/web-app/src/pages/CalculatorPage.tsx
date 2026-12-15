import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Calculator, Minus, Plus, CakeSlice } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Receta } from '../lib/types';
import { useCurrency } from '../context/CurrencyContext';
import { MoneyDisplay } from '../components/ui/MoneyDisplay';
import { EmptyState, ErrorState, LoadingCards } from '../components/ui/StateViews';

interface SimularCostoResponse {
  costoProduccion?: { USD?: number; Bs?: number };
  precioMinimoRecomendado?: { USD?: number; Bs?: number };
  precioSugerido?: { USD?: number; Bs?: number };
}

export function CalculatorPage() {
  const { tasaTrabajo, monedaTrabajo, fmtRate } = useCurrency();
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [qty, setQty] = useState(1);
  const [margin, setMargin] = useState(35);

  const recetasQuery = useQuery({
    queryKey: ['recetas'],
    queryFn: async () => {
      const res = await apiFetch<{ recetas?: Receta[]; items?: Receta[] } | Receta[]>(
        '/recetas?limit=50',
      );
      if (Array.isArray(res.data)) return res.data;
      return res.data?.recetas ?? res.data?.items ?? [];
    },
  });

  useEffect(() => {
    const first = recetasQuery.data?.[0]?.id_receta;
    if (!selectedId && first) {
      setSelectedId(first);
    }
  }, [recetasQuery.data, selectedId]);

  const costoQuery = useQuery({
    queryKey: ['simular-costo', selectedId],
    enabled: selectedId !== null,
    queryFn: async () => {
      const res = await apiFetch<SimularCostoResponse>(`/recetas/${selectedId}/simular-costo`);
      return res.data ?? null;
    },
  });

  if (recetasQuery.isLoading) return <LoadingCards count={2} />;
  if (recetasQuery.isError) {
    return (
      <ErrorState
        message="No se pudo cargar el catálogo de recetas."
        onRetry={() => void recetasQuery.refetch()}
      />
    );
  }

  const recetas = recetasQuery.data ?? [];
  if (recetas.length === 0) {
    return (
      <EmptyState
        icon={CakeSlice}
        title="Sin productos"
        message="Registra un producto primero para calcular su costo y precio de venta."
      />
    );
  }

  const costoU = parseFloat(String(costoQuery.data?.costoProduccion?.USD ?? 0));
  const precioU = costoU * (1 + margin / 100);
  const precioMinU = parseFloat(
    String(costoQuery.data?.precioMinimoRecomendado?.USD ?? precioU),
  );
  const precioSugU = parseFloat(String(costoQuery.data?.precioSugerido?.USD ?? precioU));

  return (
    <div className="max-w-2xl space-y-5 pq-enter">
      <div className="pq-card rounded-2xl p-5 space-y-5">
        <div>
          <label
            htmlFor="calc-receta"
            className="block text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-1.5"
          >
            Producto / Receta
          </label>
          <select
            id="calc-receta"
            value={selectedId ?? ''}
            onChange={(e) => {
              setSelectedId(Number(e.target.value));
              setQty(1);
            }}
            className="w-full h-11 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3.5 text-sm font-semibold"
          >
            {recetas.map((r) => (
              <option key={r.id_receta} value={r.id_receta}>
                {r.nombre_receta}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-between gap-4">
          <span className="text-sm font-semibold text-[var(--pq-on-surface-muted)]">
            Cantidad a producir
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setQty((q) => Math.max(1, q - 1))}
              aria-label="Disminuir cantidad"
              className="w-10 h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] flex items-center justify-center"
            >
              <Minus className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="pq-num font-display font-bold text-lg w-8 text-center">{qty}</span>
            <button
              type="button"
              onClick={() => setQty((q) => Math.min(999, q + 1))}
              aria-label="Aumentar cantidad"
              className="w-10 h-10 rounded-xl bg-[#ffc107] text-[#261a00] flex items-center justify-center font-bold"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between text-sm font-semibold mb-2">
            <label htmlFor="calc-margin" className="text-[var(--pq-on-surface-muted)]">
              Margen de ganancia
            </label>
            <span className="pq-num font-display font-bold text-[var(--pq-accent-text)]">
              {margin}%
            </span>
          </div>
          <input
            id="calc-margin"
            type="range"
            min={0}
            max={100}
            step={5}
            value={margin}
            onChange={(e) => setMargin(Number(e.target.value))}
            className="w-full accent-[#ffc107]"
          />
        </div>
      </div>

      {costoQuery.isLoading ? (
        <LoadingCards count={1} />
      ) : !costoQuery.data?.costoProduccion ? (
        <EmptyState
          icon={Calculator}
          title="Sin lotes con costo"
          message="Esta receta no tiene lotes con precio de compra todavía. Registra lotes en Inventario para simular el costo."
        />
      ) : (
        <div className="pq-card rounded-2xl p-5 space-y-2.5 text-sm">
          {[
            { label: 'Costo por porción', usd: costoU },
            { label: `Costo de producir ${qty} ${qty === 1 ? 'porción' : 'porciones'}`, usd: costoU * qty },
            { label: 'Precio mínimo sugerido (20%)', usd: precioMinU },
            { label: 'Precio recomendado (35%)', usd: precioSugU },
            { label: `Tu precio con margen ${margin}%`, usd: precioU, strong: true },
            { label: `Ingreso total (${qty} uds.)`, usd: precioU * qty, strong: true },
            { label: 'Ganancia estimada por porción', usd: precioU - costoU },
          ].map((row) => (
            <div
              key={row.label}
              className="flex items-center justify-between gap-3 py-2 border-b border-[var(--pq-border)] last:border-0"
            >
              <span className="text-[var(--pq-on-surface-muted)] text-xs sm:text-sm">
                {row.label}
              </span>
              <span
                className={`font-bold text-right ${
                  row.strong ? 'text-[var(--pq-accent-text)] text-base' : ''
                }`}
              >
                <MoneyDisplay usd={row.usd} inline />
              </span>
            </div>
          ))}

          <p className="text-[11px] text-[var(--pq-on-surface-muted)] pt-1">
            Basado en precios de lotes recientes. Tasa BCV: {fmtRate(tasaTrabajo)} Bs/{monedaTrabajo}.
          </p>
        </div>
      )}
    </div>
  );
}
