import * as Print from "expo-print";
import * as Sharing from "expo-sharing";

export interface ComandaItemResumen {
  nombre_receta: string;
  cantidad: number;
  pedidos_count?: number;
}

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const toNum = (val: unknown): number => {
  const n = typeof val === "number" ? val : parseFloat(String(val ?? "0"));
  return Number.isFinite(n) ? n : 0;
};

const fmtUsd = (val: unknown): string =>
  `$${toNum(val).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const fmtBs = (usdVal: unknown, tasa: number | null | undefined): string => {
  const t = toNum(tasa);
  if (t <= 0) return "";
  const bs = toNum(usdVal) * t;
  return `${bs.toLocaleString("es-VE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })} Bs.`;
};

const fmtDate = (value: unknown): string => {
  if (!value) return "—";
  const raw = String(value);
  if (/^\d{4}-\d{2}-\d{2}/.test(raw)) {
    const [y, m, d] = raw.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return raw;
  return d.toLocaleDateString("es-VE");
};

const BASE_PDF_CSS = `
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body {
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
    background: #fcf9f8;
    color: #261a00;
    padding: 28px;
    font-size: 12px;
    line-height: 1.45;
  }
  .header {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    border-bottom: 3px solid #ffc107;
    padding-bottom: 14px;
    margin-bottom: 18px;
  }
  .brand {
    font-size: 22px;
    font-weight: 800;
    color: #261a00;
    letter-spacing: -0.4px;
  }
  .brand-sub {
    font-size: 11px;
    color: #785900;
    margin-top: 2px;
  }
  .doc-meta {
    text-align: right;
  }
  .doc-badge {
    display: inline-block;
    background: #ffc107;
    color: #261a00;
    font-weight: 700;
    font-size: 11px;
    padding: 4px 10px;
    border-radius: 999px;
    margin-bottom: 4px;
  }
  .doc-date {
    font-size: 11px;
    color: #785900;
  }
  .card {
    background: #ffffff;
    border: 1px solid #e9dfc7;
    border-radius: 10px;
    padding: 14px;
    margin-bottom: 14px;
  }
  .section-title {
    font-size: 11px;
    text-transform: uppercase;
    letter-spacing: 0.6px;
    color: #785900;
    font-weight: 700;
    margin-bottom: 8px;
  }
  .grid-2 {
    display: flex;
    gap: 16px;
    justify-content: space-between;
  }
  .grid-col { flex: 1; }
  .kv { margin-bottom: 4px; }
  .kv-label { color: #785900; font-weight: 600; }
  table {
    width: 100%;
    border-collapse: collapse;
    margin-top: 4px;
  }
  th {
    text-align: left;
    font-size: 10.5px;
    text-transform: uppercase;
    letter-spacing: 0.4px;
    color: #785900;
    background: #fff8e1;
    padding: 8px 10px;
    border-bottom: 1px solid #e9dfc7;
  }
  td {
    padding: 8px 10px;
    border-bottom: 1px solid #f2ece0;
    vertical-align: top;
  }
  .num {
    text-align: right;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .totals-box {
    margin-left: auto;
    width: 280px;
    background: #fff8e1;
    border: 1px solid #ffc107;
    border-radius: 10px;
    padding: 12px 14px;
  }
  .total-row {
    display: flex;
    justify-content: space-between;
    padding: 3px 0;
    font-variant-numeric: tabular-nums;
  }
  .total-row.grand {
    border-top: 1px solid #d4a100;
    margin-top: 6px;
    padding-top: 6px;
    font-size: 14px;
    font-weight: 800;
  }
  .bs-sub {
    font-size: 10.5px;
    color: #785900;
    display: block;
    text-align: right;
  }
  .footer {
    margin-top: 22px;
    padding-top: 10px;
    border-top: 1px solid #e9dfc7;
    text-align: center;
    font-size: 10.5px;
    color: #785900;
  }
`;

async function printAndShareHtml(html: string, dialogTitle: string): Promise<string | null> {
  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: "application/pdf",
      dialogTitle,
      UTI: "com.adobe.pdf",
    });
  } else {
    await Print.printAsync({ html });
  }
  return uri;
}

/**
 * Genera y comparte un recibo PDF individual de pedido con identidad PanQueo
 * (USD/Bs según tasa vigente, detalle de productos, historial de abonos y saldo).
 */
export async function sharePedidoReceiptPdf(
  pedido: any,
  pagos: any[] = [],
  tasa: number | null = null,
): Promise<string | null> {
  const idPedido = pedido?.id_pedido ?? "—";
  const clienteNombre =
    pedido?.Cliente?.nombre ||
    pedido?.cliente_nombre ||
    "Cliente general";
  const clienteTel = pedido?.Cliente?.telefono || "";
  const fechaEntrega = fmtDate(pedido?.fecha_entrega);
  const estadoEntrega = pedido?.estado_entrega || "Por Preparar";
  const estadoPago = pedido?.estado_pago || "Pendiente";
  const tasaNum = toNum(tasa);

  const detalles: any[] = Array.isArray(pedido?.detalles)
    ? pedido.detalles
    : Array.isArray(pedido?.DetallePedidos)
      ? pedido.DetallePedidos
      : [];

  const totalUsd = toNum(pedido?.total_venta);
  const abonadoFromPagos = Array.isArray(pagos)
    ? pagos.reduce((acc, p) => acc + toNum(p?.monto_usd ?? p?.monto), 0)
    : 0;
  const totalAbonado =
    pedido?.monto_abonado !== undefined && pedido?.monto_abonado !== null
      ? toNum(pedido.monto_abonado)
      : abonadoFromPagos;
  const saldoPendiente = Math.max(0, totalUsd - totalAbonado);

  const itemsRows =
    detalles.length > 0
      ? detalles
          .map((item) => {
            const nombre =
              item?.Receta?.nombre_receta ||
              item?.nombre_receta ||
              `Producto #${item?.id_receta ?? ""}`;
            const qty = toNum(item?.cantidad);
            const unit = toNum(item?.precio_unitario);
            const sub = toNum(item?.subtotal ?? qty * unit);
            return `
              <tr>
                <td>${escapeHtml(nombre)}</td>
                <td class="num">${qty}</td>
                <td class="num">${fmtUsd(unit)}</td>
                <td class="num">
                  <strong>${fmtUsd(sub)}</strong>
                  ${tasaNum > 0 ? `<span class="bs-sub">${escapeHtml(fmtBs(sub, tasaNum))}</span>` : ""}
                </td>
              </tr>`;
          })
          .join("")
      : `<tr><td colspan="4" style="text-align:center;color:#785900;">Sin detalle de productos registrado</td></tr>`;

  const pagosSection =
    Array.isArray(pagos) && pagos.length > 0
      ? `
        <div class="card">
          <div class="section-title">Historial de abonos (${pagos.length})</div>
          <table>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Método</th>
                <th>Referencia</th>
                <th class="num">Monto</th>
              </tr>
            </thead>
            <tbody>
              ${pagos
                .map((p) => {
                  const moneda = p?.moneda || "USD";
                  const montoOrig = toNum(p?.monto);
                  const montoUsd = toNum(p?.monto_usd ?? p?.monto);
                  const montoStr =
                    moneda === "Bs"
                      ? `${montoOrig.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs. (${fmtUsd(montoUsd)})`
                      : `${fmtUsd(montoUsd)}`;
                  return `
                    <tr>
                      <td>${escapeHtml(fmtDate(p?.fecha_pago || p?.created_at))}</td>
                      <td>${escapeHtml(p?.metodo_pago || "Pago")}</td>
                      <td>${escapeHtml(p?.referencia || "—")}</td>
                      <td class="num"><strong>${escapeHtml(montoStr)}</strong></td>
                    </tr>`;
                })
                .join("")}
            </tbody>
          </table>
        </div>`
      : "";

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Recibo Pedido #${escapeHtml(idPedido)} - PanQueo</title>
  <style>${BASE_PDF_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">PanQueo</div>
      <div class="brand-sub">Inversiones Dulsal Johanel C.A. · Repostería Artesanal</div>
    </div>
    <div class="doc-meta">
      <div class="doc-badge">RECIBO PEDIDO #${escapeHtml(idPedido)}</div>
      <div class="doc-date">Emitido: ${escapeHtml(new Date().toLocaleDateString("es-VE"))}</div>
      ${tasaNum > 0 ? `<div class="doc-date">Tasa BCV: ${escapeHtml(tasaNum.toFixed(2))} Bs./USD</div>` : ""}
    </div>
  </div>

  <div class="card">
    <div class="grid-2">
      <div class="grid-col">
        <div class="section-title">Datos del cliente</div>
        <div class="kv"><span class="kv-label">Cliente:</span> ${escapeHtml(clienteNombre)}</div>
        ${clienteTel ? `<div class="kv"><span class="kv-label">Teléfono:</span> ${escapeHtml(clienteTel)}</div>` : ""}
      </div>
      <div class="grid-col">
        <div class="section-title">Estado del pedido</div>
        <div class="kv"><span class="kv-label">Entrega:</span> ${escapeHtml(fechaEntrega)} (${escapeHtml(estadoEntrega)})</div>
        <div class="kv"><span class="kv-label">Pago:</span> ${escapeHtml(estadoPago)}</div>
      </div>
    </div>
  </div>

  <div class="card">
    <div class="section-title">Detalle del pedido</div>
    <table>
      <thead>
        <tr>
          <th>Producto</th>
          <th class="num">Cant.</th>
          <th class="num">P. Unit.</th>
          <th class="num">Subtotal</th>
        </tr>
      </thead>
      <tbody>${itemsRows}</tbody>
    </table>
  </div>

  ${pagosSection}

  <div class="totals-box">
    <div class="total-row">
      <span>Total pedido</span>
      <span>
        <strong>${fmtUsd(totalUsd)}</strong>
        ${tasaNum > 0 ? `<span class="bs-sub">${escapeHtml(fmtBs(totalUsd, tasaNum))}</span>` : ""}
      </span>
    </div>
    <div class="total-row">
      <span>Total abonado</span>
      <span>
        <strong>${fmtUsd(totalAbonado)}</strong>
        ${tasaNum > 0 ? `<span class="bs-sub">${escapeHtml(fmtBs(totalAbonado, tasaNum))}</span>` : ""}
      </span>
    </div>
    <div class="total-row grand">
      <span>Saldo pendiente</span>
      <span>
        ${fmtUsd(saldoPendiente)}
        ${tasaNum > 0 ? `<span class="bs-sub">${escapeHtml(fmtBs(saldoPendiente, tasaNum))}</span>` : ""}
      </span>
    </div>
  </div>

  <div class="footer">
    Gracias por su preferencia · PanQueo Gestión de Repostería
  </div>
</body>
</html>`;

  return printAndShareHtml(html, `Recibo Pedido #${idPedido}`);
}

/**
 * Genera y comparte una comanda de cocina PDF para una fecha o rango de producción,
 * incluyendo resumen consolidado de unidades por receta y listado de pedidos del día.
 */
export async function shareComandaCocinaPdf(
  fechaLabel: string,
  itemsResumen: ComandaItemResumen[] = [],
  pedidosDia: any[] = [],
): Promise<string | null> {
  const totalUnidades = itemsResumen.reduce((acc, item) => acc + toNum(item?.cantidad), 0);

  const resumenRows =
    itemsResumen.length > 0
      ? itemsResumen
          .map(
            (item) => `
              <tr>
                <td><strong>${escapeHtml(item.nombre_receta)}</strong></td>
                <td class="num"><strong>${toNum(item.cantidad)}</strong></td>
                <td class="num">${item.pedidos_count ?? "—"}</td>
              </tr>`,
          )
          .join("")
      : `<tr><td colspan="3" style="text-align:center;color:#785900;">Sin productos programados</td></tr>`;

  const pedidosRows =
    pedidosDia.length > 0
      ? pedidosDia
          .map((p) => {
            const cliente = p?.Cliente?.nombre || p?.cliente_nombre || "Cliente general";
            const estado = p?.estado_entrega || "Por Preparar";
            const detalles: any[] = Array.isArray(p?.detalles)
              ? p.detalles
              : Array.isArray(p?.DetallePedidos)
                ? p.DetallePedidos
                : [];
            const resumenItems =
              detalles
                .map(
                  (d) =>
                    `${toNum(d?.cantidad)}× ${d?.Receta?.nombre_receta || d?.nombre_receta || "Producto"}`,
                )
                .join(", ") || "—";
            return `
              <tr>
                <td><strong>#${escapeHtml(p?.id_pedido ?? "")}</strong></td>
                <td>${escapeHtml(cliente)}</td>
                <td>${escapeHtml(resumenItems)}</td>
                <td>${escapeHtml(estado)}</td>
              </tr>`;
          })
          .join("")
      : `<tr><td colspan="4" style="text-align:center;color:#785900;">No hay pedidos para esta fecha</td></tr>`;

  const html = `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="utf-8" />
  <title>Comanda de Cocina - ${escapeHtml(fechaLabel)}</title>
  <style>${BASE_PDF_CSS}</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">PanQueo · Cocina</div>
      <div class="brand-sub">Comanda de Producción Diaria</div>
    </div>
    <div class="doc-meta">
      <div class="doc-badge">${escapeHtml(fechaLabel)}</div>
      <div class="doc-date">${pedidosDia.length} pedidos · ${totalUnidades} unidades</div>
    </div>
  </div>

  <div class="card">
    <div class="section-title">Consolidado a hornear / preparar</div>
    <table>
      <thead>
        <tr>
          <th>Receta / Producto</th>
          <th class="num">Unidades</th>
          <th class="num">Pedidos</th>
        </tr>
      </thead>
      <tbody>${resumenRows}</tbody>
    </table>
  </div>

  <div class="card">
    <div class="section-title">Desglose por pedido</div>
    <table>
      <thead>
        <tr>
          <th>Pedido</th>
          <th>Cliente</th>
          <th>Productos</th>
          <th>Estado</th>
        </tr>
      </thead>
      <tbody>${pedidosRows}</tbody>
    </table>
  </div>

  <div class="footer">
    PanQueo · Comanda generada el ${escapeHtml(new Date().toLocaleString("es-VE"))}
  </div>
</body>
</html>`;

  return printAndShareHtml(html, `Comanda Cocina - ${fechaLabel}`);
}
