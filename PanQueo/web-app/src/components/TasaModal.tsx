import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2, Edit3 } from 'lucide-react';
import { Modal } from './ui/Modal';
import { useCurrency, type CurrencyMode } from '../context/CurrencyContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';

interface TasaModalProps {
  open: boolean;
  onClose: () => void;
}

export function TasaModal({ open, onClose }: TasaModalProps) {
  const {
    mode,
    setMode,
    tasaBase,
    setTasaBase,
    rateUsd,
    rateEur,
    tasaTrabajo,
    monedaTrabajo,
    meta,
    fmtRate,
    syncBcv,
    saveManualRate,
  } = useCurrency();
  const { esAdminODev } = useAuth();
  const { showToast } = useToast();

  const [manualUsd, setManualUsd] = useState('');
  const [manualEur, setManualEur] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setManualUsd(rateUsd ? String(rateUsd) : '');
      setManualEur(rateEur ? String(rateEur) : '');
    }
  }, [open, rateUsd, rateEur]);

  const handleSync = async () => {
    setSyncing(true);
    try {
      const res = await syncBcv();
      showToast(
        `Tasas BCV actualizadas${res.respaldo ? ' (fuente de respaldo)' : ''}`,
        'success',
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo sincronizar con el BCV', 'error');
    } finally {
      setSyncing(false);
    }
  };

  const handleSaveManual = async (e: React.FormEvent) => {
    e.preventDefault();
    const usd = parseFloat(manualUsd);
    const eur = manualEur.trim() ? parseFloat(manualEur) : null;
    if (!Number.isFinite(usd) || usd <= 0) {
      showToast('Ingresa una tasa USD válida mayor a 0', 'error');
      return;
    }
    if (eur !== null && (!Number.isFinite(eur) || eur <= 0)) {
      showToast('La tasa EUR debe ser mayor a 0', 'error');
      return;
    }
    setSaving(true);
    try {
      await saveManualRate(usd, eur);
      showToast('Tasas manuales guardadas', 'success');
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo guardar la tasa', 'error');
    } finally {
      setSaving(false);
    }
  };

  const modeOptions: { id: CurrencyMode; label: string }[] = [
    { id: 'dual', label: 'DUAL $ / Bs.' },
    { id: 'usd', label: 'SOLO USD' },
    { id: 'bs', label: 'SOLO Bs.' },
  ];

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Tasa BCV y Moneda"
      subtitle="Selecciona la moneda de trabajo, el formato de montos o actualiza la tasa del día."
    >
      <div className="space-y-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-2">
            Divisa de referencia para bolívares
          </p>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (!rateUsd) return showToast('Tasa USD no disponible aún', 'error');
                setTasaBase('usd');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                tasaBase === 'usd'
                  ? 'border-[#ffc107] bg-[var(--pq-warn-bg)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:border-[var(--pq-border-strong)]'
              }`}
            >
              <div className="text-xs font-semibold text-[var(--pq-on-surface-muted)]">Dólar (USD)</div>
              <div className="pq-num font-display font-bold text-lg text-[var(--pq-on-surface)] mt-0.5">
                {fmtRate(rateUsd)} Bs.
              </div>
            </button>
            <button
              type="button"
              onClick={() => {
                if (!rateEur) return showToast('Tasa EUR no disponible aún', 'error');
                setTasaBase('eur');
              }}
              className={`rounded-xl border p-3 text-left transition ${
                tasaBase === 'eur'
                  ? 'border-[#ffc107] bg-[var(--pq-warn-bg)]'
                  : 'border-[var(--pq-border)] bg-[var(--pq-surface-1)] hover:border-[var(--pq-border-strong)]'
              }`}
            >
              <div className="text-xs font-semibold text-[var(--pq-on-surface-muted)]">Euro (EUR)</div>
              <div className="pq-num font-display font-bold text-lg text-[var(--pq-on-surface)] mt-0.5">
                {fmtRate(rateEur)} Bs.
              </div>
            </button>
          </div>
          <p className="text-xs text-[var(--pq-on-surface-muted)] mt-2">
            Trabajando con <strong>{monedaTrabajo}</strong>
            {tasaTrabajo ? `: 1 ${monedaTrabajo} = ${fmtRate(tasaTrabajo)} Bs.` : ''}
          </p>
        </div>

        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)] mb-2">
            Visualización de montos
          </p>
          <div className="grid grid-cols-3 gap-2">
            {modeOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setMode(opt.id)}
                className={`rounded-xl py-2 px-2.5 text-xs font-bold border transition ${
                  mode === opt.id
                    ? 'bg-[#ffc107] text-[#261a00] border-[#ffc107]'
                    : 'bg-[var(--pq-surface-1)] text-[var(--pq-on-surface)] border-[var(--pq-border)] hover:border-[var(--pq-border-strong)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl bg-[var(--pq-surface-1)] p-3 text-xs text-[var(--pq-on-surface-muted)] flex items-start gap-2">
          {meta.sincronizadoEn ? (
            <>
              <CheckCircle2 className="w-4 h-4 text-[var(--pq-success-text)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="font-semibold text-[var(--pq-on-surface)]">
                  Automático · {meta.fuente || 'BCV'}
                  {meta.fechaValor ? ` · fecha valor ${meta.fechaValor}` : ''}
                </div>
                <div>
                  Última sincronización:{' '}
                  {new Date(meta.sincronizadoEn).toLocaleString('es-VE', {
                    dateStyle: 'short',
                    timeStyle: 'short',
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              <Edit3 className="w-4 h-4 text-[var(--pq-accent-text)] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                Tasa manual {meta.fuente ? `(${meta.fuente})` : ''}. Puedes sincronizar con el BCV cuando lo necesites.
              </div>
            </>
          )}
        </div>

        {esAdminODev && (
          <div className="space-y-3 pt-2 border-t border-[var(--pq-border)]">
            <button
              type="button"
              onClick={handleSync}
              disabled={syncing}
              className="w-full h-10 rounded-xl bg-[#785900] text-white font-bold text-sm flex items-center justify-center gap-2 hover:brightness-110 disabled:opacity-60 transition"
            >
              <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
              {syncing ? 'Consultando BCV...' : 'Sincronizar ahora con BCV'}
            </button>

            <form onSubmit={handleSaveManual} className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--pq-on-surface-muted)]">
                Ajuste manual
              </p>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs text-[var(--pq-on-surface-muted)] mb-1" htmlFor="modal-tasa-usd">
                    Bs por USD *
                  </label>
                  <input
                    id="modal-tasa-usd"
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={manualUsd}
                    onChange={(e) => setManualUsd(e.target.value)}
                    className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm text-[var(--pq-on-surface)]"
                  />
                </div>
                <div>
                  <label className="block text-xs text-[var(--pq-on-surface-muted)] mb-1" htmlFor="modal-tasa-eur">
                    Bs por EUR (opc.)
                  </label>
                  <input
                    id="modal-tasa-eur"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={manualEur}
                    onChange={(e) => setManualEur(e.target.value)}
                    className="pq-num w-full h-10 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface-1)] px-3 text-sm text-[var(--pq-on-surface)]"
                  />
                </div>
              </div>
              <button
                type="submit"
                disabled={saving}
                className="w-full h-10 rounded-xl bg-[#ffc107] text-[#261a00] font-bold text-sm hover:brightness-95 disabled:opacity-60 transition"
              >
                {saving ? 'Guardando...' : 'Guardar tasa manual'}
              </button>
            </form>
          </div>
        )}
      </div>
    </Modal>
  );
}
