export interface ExportColumn {
  header: string;
  key: string;
  align?: 'left' | 'right' | 'center';
  width?: number;
}

export interface ExportKpi {
  label: string;
  value: string;
}

export interface ExportTablePayload {
  title: string;
  subtitle?: string;
  filename: string;
  tasaBcv: number | null;
  monedaBase?: 'USD' | 'EUR';
  kpis?: ExportKpi[];
  columns: ExportColumn[];
  rows: Array<Record<string, string | number>>;
}

function formatRateLabel(tasaBcv: number | null, monedaBase: 'USD' | 'EUR' = 'USD'): string {
  if (!tasaBcv || tasaBcv <= 0) return 'Tasa BCV: No disponible';
  const fmt = tasaBcv.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  return `Tasa BCV (${monedaBase}): ${fmt} Bs.`;
}

export function formatDualAmount(
  usd: number | string | null | undefined,
  tasaBcv: number | null,
): { usdText: string; bsText: string } {
  const n = typeof usd === 'number' ? usd : parseFloat(String(usd ?? 0));
  const safe = Number.isFinite(n) ? n : 0;
  const usdText = `$ ${safe.toFixed(2)}`;
  if (!tasaBcv || tasaBcv <= 0) {
    return { usdText, bsText: '—' };
  }
  const bs = safe * tasaBcv;
  const bsText = `${bs.toLocaleString('es-VE', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Bs.`;
  return { usdText, bsText };
}

export async function exportToPdf(payload: ExportTablePayload): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const isWide = payload.columns.length > 6;
  const doc = new jsPDF({
    orientation: isWide ? 'landscape' : 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Brand header band (#ffc107 / #261a00)
  doc.setFillColor(255, 193, 7);
  doc.rect(0, 0, pageWidth, 64, 'F');

  doc.setTextColor(38, 26, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('PanQueo', marginX, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.text(payload.title, marginX, 46);

  const nowStr = new Date().toLocaleString('es-VE');
  const rateStr = formatRateLabel(payload.tasaBcv, payload.monedaBase);
  doc.setFontSize(9);
  doc.text(`Generado: ${nowStr}`, pageWidth - marginX, 28, { align: 'right' });
  doc.text(rateStr, pageWidth - marginX, 46, { align: 'right' });

  let cursorY = 82;

  if (payload.subtitle) {
    doc.setTextColor(120, 89, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(payload.subtitle, marginX, cursorY);
    cursorY += 16;
  }

  if (payload.kpis && payload.kpis.length > 0) {
    doc.setFontSize(9);
    const kpiLine = payload.kpis.map((k) => `${k.label}: ${k.value}`).join('   |   ');
    doc.setTextColor(40, 35, 25);
    doc.setFont('helvetica', 'normal');
    doc.text(kpiLine, marginX, cursorY, { maxWidth: pageWidth - marginX * 2 });
    cursorY += 18;
  }

  const head = [payload.columns.map((c) => c.header)];
  const body = payload.rows.map((row) =>
    payload.columns.map((c) => {
      const val = row[c.key];
      return val === null || val === undefined ? '' : String(val);
    }),
  );

  const columnStyles: Record<number, { halign?: 'left' | 'right' | 'center' }> = {};
  payload.columns.forEach((col, idx) => {
    if (col.align) columnStyles[idx] = { halign: col.align };
  });

  autoTable(doc, {
    startY: cursorY,
    head,
    body,
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [27, 28, 28],
      lineColor: [220, 214, 204],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [120, 89, 0],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [252, 249, 248],
    },
    columnStyles,
    didDrawPage: (data) => {
      const pageCount = doc.getNumberOfPages();
      doc.setFontSize(8);
      doc.setTextColor(120, 110, 95);
      doc.text(
        `PanQueo · Página ${data.pageNumber} de ${pageCount}`,
        pageWidth - marginX,
        doc.internal.pageSize.getHeight() - 18,
        { align: 'right' },
      );
    },
  });

  doc.save(`${payload.filename}.pdf`);
}

export async function exportToExcel(payload: ExportTablePayload): Promise<void> {
  const ExcelJSModule = await import('exceljs');
  const ExcelJS = ExcelJSModule.default ?? ExcelJSModule;

  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'PanQueo';
  workbook.created = new Date();

  const sheetName = payload.title.replace(/[\\/*?:[\]]/g, '').slice(0, 31) || 'Reporte';
  const sheet = workbook.addWorksheet(sheetName);

  const titleRow = sheet.addRow([`PanQueo — ${payload.title}`]);
  titleRow.font = { bold: true, size: 14, color: { argb: 'FF261A00' } };

  const metaRow = sheet.addRow([
    `Generado: ${new Date().toLocaleString('es-VE')}`,
    formatRateLabel(payload.tasaBcv, payload.monedaBase),
    payload.subtitle ?? '',
  ]);
  metaRow.font = { size: 10, color: { argb: 'FF785900' } };

  if (payload.kpis && payload.kpis.length > 0) {
    const kpiRow = sheet.addRow(payload.kpis.map((k) => `${k.label}: ${k.value}`));
    kpiRow.font = { bold: true, size: 10 };
  }

  sheet.addRow([]);

  const headerRow = sheet.addRow(payload.columns.map((c) => c.header));
  headerRow.eachCell((cell) => {
    cell.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FFFFC107' },
    };
    cell.font = { bold: true, color: { argb: 'FF261A00' } };
    cell.border = {
      bottom: { style: 'thin', color: { argb: 'FF785900' } },
    };
  });

  for (const row of payload.rows) {
    const dataRow = sheet.addRow(
      payload.columns.map((c) => {
        const v = row[c.key];
        return v === null || v === undefined ? '' : v;
      }),
    );
    payload.columns.forEach((col, idx) => {
      if (col.align) {
        dataRow.getCell(idx + 1).alignment = { horizontal: col.align };
      }
    });
  }

  payload.columns.forEach((col, idx) => {
    const column = sheet.getColumn(idx + 1);
    const maxLen = Math.max(
      col.header.length,
      ...payload.rows.map((r) => String(r[col.key] ?? '').length),
    );
    column.width = col.width ?? Math.min(Math.max(maxLen + 4, 12), 42);
  });

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${payload.filename}.xlsx`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
