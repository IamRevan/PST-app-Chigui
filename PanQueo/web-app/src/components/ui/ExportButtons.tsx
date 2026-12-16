import { useState } from 'react';
import { FileSpreadsheet, FileText } from 'lucide-react';
import { useToast } from '../../context/ToastContext';
import { exportToExcel, exportToPdf, type ExportTablePayload } from '../../lib/export';

interface ExportButtonsProps {
  buildPayload: () => ExportTablePayload;
  disabled?: boolean;
  compact?: boolean;
}

export function ExportButtons({ buildPayload, disabled = false, compact = false }: ExportButtonsProps) {
  const { showToast } = useToast();
  const [busy, setBusy] = useState<'pdf' | 'xlsx' | null>(null);

  const handleExport = async (kind: 'pdf' | 'xlsx') => {
    if (busy || disabled) return;
    setBusy(kind);
    try {
      const payload = buildPayload();
      if (kind === 'pdf') {
        await exportToPdf(payload);
        showToast('PDF exportado correctamente.', 'success');
      } else {
        await exportToExcel(payload);
        showToast('Excel (.xlsx) exportado correctamente.', 'success');
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo exportar el archivo.', 'error');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="inline-flex items-center gap-1.5" role="group" aria-label="Exportar datos">
      <button
        type="button"
        onClick={() => void handleExport('pdf')}
        disabled={disabled || busy !== null}
        title="Exportar a PDF"
        aria-label="Exportar a PDF"
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] text-xs font-bold hover:border-[var(--pq-border-strong)] disabled:opacity-50 transition"
      >
        <FileText className="w-3.5 h-3.5 text-[var(--pq-danger-text)]" aria-hidden="true" />
        {!compact && <span>{busy === 'pdf' ? 'PDF...' : 'PDF'}</span>}
      </button>
      <button
        type="button"
        onClick={() => void handleExport('xlsx')}
        disabled={disabled || busy !== null}
        title="Exportar a Excel (.xlsx)"
        aria-label="Exportar a Excel"
        className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-[var(--pq-border)] bg-[var(--pq-surface)] text-xs font-bold hover:border-[var(--pq-border-strong)] disabled:opacity-50 transition"
      >
        <FileSpreadsheet className="w-3.5 h-3.5 text-[var(--pq-success-text)]" aria-hidden="true" />
        {!compact && <span>{busy === 'xlsx' ? 'Excel...' : 'Excel'}</span>}
      </button>
    </div>
  );
}
