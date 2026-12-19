import type { PagoPedido, Pedido } from './types';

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

export interface ComandaItemResumen {
  nombre_receta: string;
  cantidad: number;
  pedidos_count?: number;
}

function toSafeNumber(val: number | string | null | undefined): number {
  const n = typeof val === 'number' ? val : parseFloat(String(val ?? 0));
  return Number.isFinite(n) ? n : 0;
}

function formatDateText(value?: string | null): string {
  if (!value) return '—';
  const d = new Date(value.length === 10 ? `${value}T12:00:00` : value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleDateString('es-VE', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
  });
}

export async function exportPedidoReceiptPdf(
  pedido: Pedido,
  pagos: PagoPedido[] = [],
  tasa: number | null = null,
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;

  // Brand header band (#ffc107 / #261a00)
  doc.setFillColor(255, 193, 7);
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(38, 26, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('PanQueo', marginX, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Recibo de Pedido #${pedido.id_pedido}`, marginX, 47);

  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString('es-VE')}`, pageWidth - marginX, 28, {
    align: 'right',
  });
  doc.text(formatRateLabel(tasa, 'USD'), pageWidth - marginX, 47, { align: 'right' });

  let cursorY = 86;

  const clienteNombre =
    `${pedido.Cliente?.nombre ?? ''} ${pedido.Cliente?.apellido ?? ''}`.trim() || 'Cliente general';
  const clienteMeta = [
    pedido.Cliente?.cedula ? `C.I.: ${pedido.Cliente.cedula}` : null,
    pedido.Cliente?.telefono ? `Tel.: ${pedido.Cliente.telefono}` : null,
  ]
    .filter(Boolean)
    .join('   ·   ');

  // Client & Order summary box
  doc.setFillColor(252, 249, 248);
  doc.setDrawColor(220, 214, 204);
  doc.roundedRect(marginX, cursorY, pageWidth - marginX * 2, pedido.notas ? 78 : 62, 6, 6, 'FD');

  doc.setTextColor(120, 89, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text('DATOS DEL CLIENTE Y PEDIDO', marginX + 12, cursorY + 16);

  doc.setTextColor(27, 28, 28);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(clienteNombre, marginX + 12, cursorY + 33);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  if (clienteMeta) {
    doc.text(clienteMeta, marginX + 12, cursorY + 48);
  }

  const entregaText = `Entrega: ${formatDateText(pedido.fecha_entrega)}`;
  const estadoText = `Estado: ${pedido.estado_entrega}  |  Pago: ${pedido.estado_pago}`;
  doc.text(entregaText, pageWidth - marginX - 12, cursorY + 33, { align: 'right' });
  doc.text(estadoText, pageWidth - marginX - 12, cursorY + 48, { align: 'right' });

  if (pedido.notas) {
    doc.setTextColor(90, 82, 70);
    doc.text(`Notas: ${pedido.notas}`, marginX + 12, cursorY + 66, {
      maxWidth: pageWidth - marginX * 2 - 24,
    });
  }

  cursorY += pedido.notas ? 94 : 78;

  const detalles = pedido.DetallePedidos ?? pedido.detalle ?? [];
  const detalleRows = detalles.map((d) => {
    const qty = toSafeNumber(d.cantidad);
    const unit = toSafeNumber(d.precio_unitario ?? d.Receta?.precio_sugerido);
    const subtotal = qty * unit;
    const unitFmt = formatDualAmount(unit, tasa);
    const subFmt = formatDualAmount(subtotal, tasa);
    return [
      d.Receta?.nombre_receta ?? `Receta #${d.id_receta}`,
      String(qty),
      unitFmt.usdText,
      subFmt.usdText,
      subFmt.bsText,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [['Producto / Receta', 'Cant.', 'P. Unit. USD', 'Subtotal USD', 'Subtotal Bs.']],
    body: detalleRows.length > 0 ? detalleRows : [['Sin productos registrados', '—', '—', '—', '—']],
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 9,
      cellPadding: 6,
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
    columnStyles: {
      1: { halign: 'right' },
      2: { halign: 'right' },
      3: { halign: 'right' },
      4: { halign: 'right' },
    },
  });

  const lastTableY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
    ?.finalY;
  cursorY = (lastTableY ?? cursorY + 40) + 18;

  const totalUsd = toSafeNumber(pedido.costo_total);
  const pagosSum = pagos.reduce((acc, p) => acc + toSafeNumber(p.monto_usd), 0);
  const abonadoUsd =
    pedido.monto_abonado !== undefined && pedido.monto_abonado !== null
      ? Math.max(toSafeNumber(pedido.monto_abonado), pagosSum)
      : pagosSum;
  const saldoUsd = Math.max(0, totalUsd - abonadoUsd);

  const totalFmt = formatDualAmount(totalUsd, tasa);
  const abonadoFmt = formatDualAmount(abonadoUsd, tasa);
  const saldoFmt = formatDualAmount(saldoUsd, tasa);

  // Totals summary box
  const summaryWidth = 250;
  const summaryX = pageWidth - marginX - summaryWidth;
  doc.setFillColor(252, 249, 248);
  doc.setDrawColor(120, 89, 0);
  doc.roundedRect(summaryX, cursorY, summaryWidth, 68, 6, 6, 'FD');

  doc.setFontSize(9.5);
  doc.setTextColor(27, 28, 28);
  doc.setFont('helvetica', 'normal');
  doc.text('Total Pedido:', summaryX + 12, cursorY + 18);
  doc.text(`${totalFmt.usdText} (${totalFmt.bsText})`, summaryX + summaryWidth - 12, cursorY + 18, {
    align: 'right',
  });

  doc.text('Total Abonado:', summaryX + 12, cursorY + 36);
  doc.text(
    `${abonadoFmt.usdText} (${abonadoFmt.bsText})`,
    summaryX + summaryWidth - 12,
    cursorY + 36,
    { align: 'right' },
  );

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(saldoUsd > 0.009 ? 186 : 21, saldoUsd > 0.009 ? 26 : 128, saldoUsd > 0.009 ? 26 : 61);
  doc.text('Saldo Pendiente:', summaryX + 12, cursorY + 55);
  doc.text(`${saldoFmt.usdText} (${saldoFmt.bsText})`, summaryX + summaryWidth - 12, cursorY + 55, {
    align: 'right',
  });

  cursorY += 86;

  if (pagos.length > 0) {
    doc.setTextColor(120, 89, 0);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text('Historial de Abonos', marginX, cursorY);
    cursorY += 8;

    const pagoRows = pagos.map((p) => {
      const mFmt = formatDualAmount(p.monto_usd, tasa);
      return [
        formatDateText(p.fecha_pago),
        p.metodo_pago || '—',
        p.referencia || '—',
        mFmt.usdText,
        mFmt.bsText,
      ];
    });

    autoTable(doc, {
      startY: cursorY,
      head: [['Fecha', 'Método', 'Referencia', 'Monto USD', 'Equiv. Bs.']],
      body: pagoRows,
      margin: { left: marginX, right: marginX },
      styles: {
        fontSize: 8.5,
        cellPadding: 5,
        textColor: [27, 28, 28],
        lineColor: [220, 214, 204],
        lineWidth: 0.4,
      },
      headStyles: {
        fillColor: [38, 26, 0],
        textColor: [255, 193, 7],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [252, 249, 248],
      },
      columnStyles: {
        3: { halign: 'right' },
        4: { halign: 'right' },
      },
    });
  }

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 110, 95);
    doc.text(
      `PanQueo · Recibo Pedido #${pedido.id_pedido} · Página ${i} de ${totalPages}`,
      pageWidth - marginX,
      doc.internal.pageSize.getHeight() - 18,
      { align: 'right' },
    );
  }

  doc.save(`panqueo-recibo-pedido-${pedido.id_pedido}.pdf`);
}

export async function exportComandaCocinaPdf(
  fechaLabel: string,
  itemsResumen: ComandaItemResumen[],
  pedidosDia: Pedido[],
): Promise<void> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([
    import('jspdf'),
    import('jspdf-autotable'),
  ]);

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'pt',
    format: 'a4',
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const marginX = 36;
  const totalUnidades = itemsResumen.reduce((acc, item) => acc + toSafeNumber(item.cantidad), 0);

  // Brand header band (#ffc107 / #261a00)
  doc.setFillColor(255, 193, 7);
  doc.rect(0, 0, pageWidth, 68, 'F');

  doc.setTextColor(38, 26, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(18);
  doc.text('PanQueo · Comanda de Cocina', marginX, 28);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.text(`Jornada: ${fechaLabel}`, marginX, 47);

  doc.setFontSize(9);
  doc.text(`Generado: ${new Date().toLocaleString('es-VE')}`, pageWidth - marginX, 28, {
    align: 'right',
  });
  doc.text(
    `${pedidosDia.length} pedido(s) · ${totalUnidades} unidad(es)`,
    pageWidth - marginX,
    47,
    { align: 'right' },
  );

  let cursorY = 88;

  // Section 1: Totals per recipe
  doc.setTextColor(120, 89, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text('1. Totales a Hornear / Preparar por Receta', marginX, cursorY);
  cursorY += 10;

  const resumenRows = itemsResumen.map((item) => [
    item.nombre_receta,
    String(toSafeNumber(item.cantidad)),
    item.pedidos_count !== undefined ? String(item.pedidos_count) : '—',
  ]);

  autoTable(doc, {
    startY: cursorY,
    head: [['Receta / Producto', 'Unidades Totales', 'En Pedidos']],
    body:
      resumenRows.length > 0
        ? resumenRows
        : [['Sin recetas programadas para esta jornada', '0', '0']],
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 9.5,
      cellPadding: 6,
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
    columnStyles: {
      1: { halign: 'right', fontStyle: 'bold' },
      2: { halign: 'right' },
    },
  });

  const afterResumenY = (doc as unknown as { lastAutoTable?: { finalY?: number } }).lastAutoTable
    ?.finalY;
  cursorY = (afterResumenY ?? cursorY + 40) + 22;

  // Section 2: Orders to deliver
  doc.setTextColor(120, 89, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11);
  doc.text(`2. Pedidos Programados (${pedidosDia.length})`, marginX, cursorY);
  cursorY += 10;

  const pedidosRows = pedidosDia.map((p) => {
    const cliente = `${p.Cliente?.nombre ?? ''} ${p.Cliente?.apellido ?? ''}`.trim() || 'Sin cliente';
    const detalles = p.DetallePedidos ?? p.detalle ?? [];
    const detalleText =
      detalles.length > 0
        ? detalles
            .map((d) => `${toSafeNumber(d.cantidad)}x ${d.Receta?.nombre_receta ?? `Receta #${d.id_receta}`}`)
            .join(', ')
        : '—';
    return [
      `#${p.id_pedido}`,
      cliente,
      detalleText,
      p.estado_entrega,
      p.notas || '—',
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [['Pedido', 'Cliente', 'Productos', 'Estado', 'Notas']],
    body:
      pedidosRows.length > 0
        ? pedidosRows
        : [['—', 'Sin pedidos programados', '—', '—', '—']],
    margin: { left: marginX, right: marginX },
    styles: {
      fontSize: 8.5,
      cellPadding: 5,
      textColor: [27, 28, 28],
      lineColor: [220, 214, 204],
      lineWidth: 0.4,
    },
    headStyles: {
      fillColor: [38, 26, 0],
      textColor: [255, 193, 7],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [252, 249, 248],
    },
    columnStyles: {
      0: { fontStyle: 'bold', cellWidth: 46 },
      3: { cellWidth: 68 },
    },
  });

  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setFontSize(8);
    doc.setTextColor(120, 110, 95);
    doc.text(
      `PanQueo · Comanda de Cocina (${fechaLabel}) · Página ${i} de ${totalPages}`,
      pageWidth - marginX,
      doc.internal.pageSize.getHeight() - 18,
      { align: 'right' },
    );
  }

  const safeSlug = fechaLabel
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') || 'dia';
  doc.save(`panqueo-comanda-${safeSlug}.pdf`);
}
