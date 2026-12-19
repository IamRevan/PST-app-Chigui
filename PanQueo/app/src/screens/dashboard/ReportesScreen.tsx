import { useState, useCallback, useMemo, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { BarChart, PieChart } from "react-native-gifted-charts";
import {
  ArrowLeft,
  Factory,
  CalendarDays,
  Receipt,
  AlertTriangle,
  History,
  Wallet,
  ReceiptText,
  BarChart3,
  CakeSlice,
  CalendarCheck2,
  Calendar,
  Package,
  CheckCircle2,
  Banknote,
  BadgeCheck,
  FileDown,
} from "lucide-react-native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Badge, Icon, PressableScale, FadeInView, SkeletonBox, useToast } from "../../components/ui";
import type { LucideIcon } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import {
  useReportesProduccion,
  useReportesMermas,
  useReportesTrazabilidad,
  useReportesBalance,
  useReportesCierreCaja,
  useReportesAgendaProduccion,
} from "../../lib/hooks/useReportes";
import { usePedidosEntregados } from "../../lib/hooks/usePedidos";
import { useCurrency } from "../../lib/currency";
import { useAuth } from "../../auth";
import { hoyLocalISO } from "../../lib/utils/constants";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

type ReportTabKey =
  | "produccion"
  | "agenda"
  | "cierre"
  | "mermas"
  | "trazabilidad"
  | "balance"
  | "historial";

interface ScreenProps {
  navigation: any;
  route?: {
    params?: {
      initialTab?: ReportTabKey;
    };
  };
}

interface ReportTabConfig {
  key: ReportTabKey;
  label: string;
  icon: LucideIcon;
  adminOnly?: boolean;
}

interface AgendaRango {
  dias: number;
  label: string;
}

interface ProduccionReport {
  totalProducido?: number;
  producidosPorReceta?: Record<string, number | string>;
}

interface AgendaPedidoItem {
  id_pedido: number;
  cliente?: string | { nombre?: string; apellido?: string } | null;
  estado_entrega?: string;
  costo_total?: number | string | null;
}

interface AgendaDia {
  fecha: string;
  pedidos?: AgendaPedidoItem[];
}

interface AgendaInsumo {
  id_ingrediente?: number;
  nombre_ing?: string;
  unidad_medida?: string;
  faltante?: number | string;
  requerido?: number | string;
  disponible?: number | string;
  suficiente?: boolean;
}

interface AgendaReport {
  fecha_inicio?: string | null;
  fecha_fin?: string | null;
  total_pedidos?: number;
  dias?: AgendaDia[];
  insumos_consolidados?: AgendaInsumo[];
}

interface CierreMetodo {
  metodo_pago?: string;
  moneda?: string;
  cantidad?: number;
  total_usd?: number | string;
  total_original?: number | string;
}

interface CierrePago {
  id_pago?: number;
  id_pedido?: number;
  metodo_pago?: string;
  moneda?: string;
  referencia?: string;
  monto_original?: number | string;
  monto_usd?: number | string;
  Usuario?: { nombre?: string } | null;
}

interface CierreCajaReport {
  fecha?: string | null;
  total_usd?: number | string;
  total_bs_estimado?: number | string;
  cantidad_pagos?: number;
  por_metodo?: CierreMetodo[];
  pagos?: CierrePago[];
}

interface MermaLote {
  id_lote: number;
  id_ingrediente?: number;
  fecha_venc?: string;
  cantidad_actual?: number | string;
  Ingrediente?: { nombre_ing?: string; unidad_medida?: string } | null;
}

interface MermasReport {
  totalLotesVencidos?: number;
  mermaTotal?: number | string;
  mermaValorEstimado?: number | string;
  lotes?: MermaLote[];
}

interface TrazabilidadRegistro {
  id_consumo?: number;
  ingrediente?: string;
  cantidad_consumida?: number | string;
  fefo?: boolean;
  fecha_consumo?: string;
  lote?: { id_lote?: number; fecha_venc?: string } | null;
  pedido?: { id_pedido?: number } | null;
  lotes_mas_antiguos_omitidos?: Array<{ id_lote?: number } | number | string>;
}

interface TrazabilidadReport {
  totalRegistros?: number;
  totalConsumido?: number | string;
  violacionesFEFO?: number;
  registros?: TrazabilidadRegistro[];
}

interface BalanceReport {
  totalAbonado?: number | string;
  balancePendiente?: number | string;
  totalVentas?: number | string | null;
}

interface HistorialPedido {
  id_pedido: number;
  fecha_entrega?: string | null;
  estado_pago?: string | null;
  costo_total?: number | string | null;
  Cliente?: { nombre?: string; apellido?: string } | null;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const BASE_TABS: ReportTabConfig[] = [
  { key: "produccion", label: "Producción", icon: Factory },
  { key: "agenda", label: "Agenda", icon: CalendarDays },
  { key: "cierre", label: "Cierre Caja", icon: Receipt, adminOnly: true },
  { key: "mermas", label: "Mermas", icon: AlertTriangle },
  { key: "trazabilidad", label: "FEFO", icon: History },
  { key: "balance", label: "Balance", icon: Wallet },
  { key: "historial", label: "Historial", icon: ReceiptText },
];

const AGENDA_RANGOS: AgendaRango[] = [
  { dias: 1, label: "Hoy" },
  { dias: 7, label: "7 días" },
  { dias: 14, label: "14 días" },
];

const formatMontoMoneda = (monto: unknown, moneda: string): string => {
  const n = toNum(monto);
  if (moneda === "Bs") return `Bs ${n.toFixed(2)}`;
  if (moneda === "EUR") return `€${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
};

export const ReportesScreen = ({ navigation, route }: ScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const initialTab = route?.params?.initialTab;
  const [activeTab, setActiveTab] = useState<ReportTabKey>(initialTab || "produccion");
  const [agendaDias, setAgendaDias] = useState<number>(7);
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);
  const [chartWidth, setChartWidth] = useState(0);

  const { user } = useAuth();
  const rolUsuario = String(user?.rol || "").toLowerCase();
  const isAdmin = rolUsuario === "admin" || rolUsuario === "desarrollador";
  const tabs = BASE_TABS.filter((t) => !t.adminOnly || isAdmin);

  useEffect(() => {
    if (initialTab && tabs.some((t) => t.key === initialTab)) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const hoyISO = hoyLocalISO();
  const finAgendaISO = hoyLocalISO(agendaDias - 1);

  const { data: rawProd, loading: loadingProd, refetch: refetchProd } = useReportesProduccion();
  const { data: rawMermas, loading: loadingMermas, refetch: refetchMermas } = useReportesMermas();
  const { data: rawTraz, loading: loadingTraz, refetch: refetchTraz } = useReportesTrazabilidad();
  const { data: rawBalance, loading: loadingBalance, refetch: refetchBalance } = useReportesBalance();
  const {
    data: rawHistorial,
    loading: loadingHistorial,
    refetch: refetchHistorial,
  } = usePedidosEntregados();
  const {
    data: rawCierre,
    loading: loadingCierre,
    refetch: refetchCierre,
  } = useReportesCierreCaja(hoyISO, isAdmin);
  const {
    data: rawAgenda,
    loading: loadingAgenda,
    refetch: refetchAgenda,
  } = useReportesAgendaProduccion(hoyISO, finAgendaISO);

  const { formatDual, tasaTrabajo, monedaTrabajo } = useCurrency();

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const jobs: Array<Promise<unknown>> = [
        refetchProd(),
        refetchMermas(),
        refetchTraz(),
        refetchBalance(),
        refetchHistorial(),
        refetchAgenda(),
      ];
      if (isAdmin) jobs.push(refetchCierre());
      await Promise.all(jobs);
    } finally {
      setRefreshing(false);
    }
  }, [
    refetchProd,
    refetchMermas,
    refetchTraz,
    refetchBalance,
    refetchHistorial,
    refetchAgenda,
    refetchCierre,
    isAdmin,
  ]);

  const produccion = (rawProd || {}) as ProduccionReport;
  const mermas = (rawMermas || {}) as MermasReport;
  const trazabilidad = (rawTraz || {}) as TrazabilidadReport;
  const balance = (rawBalance || {}) as BalanceReport;
  const cierre = (rawCierre || {}) as CierreCajaReport;
  const agenda = (rawAgenda || {}) as AgendaReport;
  const historial: HistorialPedido[] = Array.isArray(rawHistorial)
    ? rawHistorial
    : (rawHistorial as { pedidos?: HistorialPedido[] } | null)?.pedidos || [];

  const porMetodoCierre = Array.isArray(cierre.por_metodo) ? cierre.por_metodo : [];
  const pagosCierre = Array.isArray(cierre.pagos) ? cierre.pagos : [];
  const maxMetodoUsd = Math.max(
    1,
    ...porMetodoCierre.map((m) => toNum(m.total_usd)),
  );

  const diasAgenda = Array.isArray(agenda.dias) ? agenda.dias : [];
  const insumosAgenda = Array.isArray(agenda.insumos_consolidados)
    ? agenda.insumos_consolidados
    : [];
  const insumosFaltantesCount = insumosAgenda.filter(
    (ins) => ins.suficiente === false || toNum(ins.faltante) > 0,
  ).length;

  const recetasProd = Object.entries(produccion.producidosPorReceta || {}).sort(
    (a, b) => toNum(b[1]) - toNum(a[1]),
  );
  const maxProd = Math.max(1, ...recetasProd.map((r) => toNum(r[1])));

  const shortLabel = (raw: string, max = 9) => {
    const clean = String(raw || "").trim();
    return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
  };

  const piePalette = [
    colors.primaryContainer,
    colors.primary,
    colors.tertiary,
    colors.enCocina,
    colors.secondary,
    colors.error,
  ];
  const pieMetodosData = porMetodoCierre
    .map((m, idx) => ({
      value: Math.max(0, toNum(m.total_usd)),
      color: piePalette[idx % piePalette.length],
      label: `${m.metodo_pago || "Método"} (${m.moneda || "USD"})`,
    }))
    .filter((d) => d.value > 0);
  const pieMetodosTotal = pieMetodosData.reduce((s, d) => s + d.value, 0);

  const lotesVencidos = Array.isArray(mermas.lotes) ? mermas.lotes : [];
  const topMermasBarData = lotesVencidos
    .slice()
    .sort((a, b) => toNum(b.cantidad_actual) - toNum(a.cantidad_actual))
    .slice(0, 6)
    .map((l) => {
      const val = Math.max(0, toNum(l.cantidad_actual));
      const label = shortLabel(
        l.Ingrediente?.nombre_ing || `Lote ${l.id_lote}`,
        8,
      );
      return {
        value: val,
        label,
        frontColor: colors.error,
        topLabelComponent: () => (
          <Text style={[styles.chartTopVal, { color: colors.error }]}>{val}</Text>
        ),
      };
    });
  const maxMermaVal = Math.max(1, ...topMermasBarData.map((d) => d.value));
  const registrosTraz = Array.isArray(trazabilidad.registros) ? trazabilidad.registros : [];

  const totalAbonadoNum = toNum(balance.totalAbonado);
  const pendienteNum = toNum(balance.balancePendiente);
  const totalVentasNum =
    balance.totalVentas != null
      ? toNum(balance.totalVentas)
      : totalAbonadoNum + pendienteNum;
  const maxBalanceNum = Math.max(1, totalVentasNum, totalAbonadoNum, pendienteNum);

  const balanceBars = [
    {
      label: "Ventas Totales",
      amount: totalVentasNum,
      color: colors.primaryContainer,
      textColor: colors.primary,
    },
    {
      label: "Cobrado",
      amount: totalAbonadoNum,
      color: colors.tertiary,
      textColor: colors.tertiary,
    },
    {
      label: "Por Cobrar",
      amount: pendienteNum,
      color: colors.error,
      textColor: colors.error,
    },
  ];

  const escapeHtml = (val: unknown) =>
    String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const handleExportPdf = async () => {
    if (exportingPdf) return;
    setExportingPdf(true);
    try {
      let reportTitle = "Reporte General";
      let kpis: Array<{ label: string; value: string }> = [];
      let headers: string[] = [];
      let rows: string[][] = [];

      if (activeTab === "produccion") {
        reportTitle = "Reporte de Producción";
        kpis = [{ label: "Unidades producidas", value: String(produccion.totalProducido ?? 0) }];
        headers = ["Receta", "Unidades"];
        rows = recetasProd.map(([nombre, cant]) => [nombre, String(cant)]);
      } else if (activeTab === "agenda") {
        reportTitle = `Agenda de Producción (${agendaDias} días)`;
        kpis = [
          { label: "Días", value: String(diasAgenda.length) },
          { label: "Insumos faltantes", value: String(insumosFaltantesCount) },
        ];
        headers = ["Fecha", "Pedido", "Estado", "Monto"];
        rows = diasAgenda.flatMap((d) =>
          (Array.isArray(d.pedidos) ? d.pedidos : []).map((p) => {
            const cli =
              typeof p.cliente === "string"
                ? p.cliente
                : p.cliente
                  ? `${p.cliente.nombre || ""} ${p.cliente.apellido || ""}`.trim()
                  : "Cliente general";
            return [
              d.fecha || "",
              `#${p.id_pedido} · ${cli}`,
              p.estado_entrega || "—",
              formatDual(p.costo_total || 0),
            ];
          }),
        );
      } else if (activeTab === "cierre") {
        reportTitle = `Cierre de Caja (${hoyISO})`;
        kpis = [
          { label: "Total Recaudado", value: formatDual(cierre.total_usd || 0) },
          { label: "Pagos", value: String(cierre.cantidad_pagos ?? pagosCierre.length) },
        ];
        headers = ["Método", "Moneda", "Pagos", "Monto Original", "Equiv. USD"];
        rows = porMetodoCierre.map((m) => [
          m.metodo_pago || "Método",
          m.moneda || "USD",
          String(m.cantidad ?? 0),
          formatMontoMoneda(m.total_original ?? m.total_usd, m.moneda || "USD"),
          `$${toNum(m.total_usd).toFixed(2)}`,
        ]);
      } else if (activeTab === "mermas") {
        reportTitle = "Reporte de Mermas (FEFO)";
        kpis = [{ label: "Lotes vencidos", value: String(lotesVencidos.length) }];
        headers = ["Ingrediente", "Lote", "Venció", "Cantidad"];
        rows = lotesVencidos.map((l) => [
          l.Ingrediente?.nombre_ing || `Ingrediente #${l.id_ingrediente}`,
          `#${l.id_lote}`,
          String(l.fecha_venc || "").slice(0, 10),
          String(l.cantidad_actual ?? 0),
        ]);
      } else if (activeTab === "trazabilidad") {
        reportTitle = "Auditoría y Trazabilidad FEFO";
        kpis = [{ label: "Registros", value: String(registrosTraz.length) }];
        headers = ["Ingrediente", "Lote", "Cantidad", "Pedido", "Fecha"];
        rows = registrosTraz.map((r) => [
          r.ingrediente || "—",
          `#${r.lote?.id_lote ?? "?"}`,
          String(r.cantidad_consumida ?? 0),
          r.pedido ? `#${r.pedido.id_pedido}` : "Ajuste",
          String(r.fecha_consumo || "").slice(0, 10),
        ]);
      } else if (activeTab === "balance") {
        reportTitle = "Balance Financiero";
        kpis = [
          { label: "Ventas Totales", value: formatDual(totalVentasNum) },
          { label: "Cobrado", value: formatDual(totalAbonadoNum) },
          { label: "Por Cobrar", value: formatDual(pendienteNum) },
        ];
        headers = ["Concepto", "Monto"];
        rows = balanceBars.map((b) => [b.label, formatDual(b.amount)]);
      } else {
        reportTitle = "Historial de Pedidos Entregados";
        kpis = [{ label: "Entregados", value: String(historial.length) }];
        headers = ["Pedido", "Cliente", "Entrega", "Estado Pago", "Total"];
        rows = historial.map((p) => [
          `#${p.id_pedido}`,
          `${p.Cliente?.nombre || "Cliente general"} ${p.Cliente?.apellido || ""}`.trim(),
          p.fecha_entrega ? String(p.fecha_entrega).slice(0, 10) : "—",
          p.estado_pago || "Pendiente",
          formatDual(p.costo_total || 0),
        ]);
      }

      const tasaNum = parseFloat(String(tasaTrabajo ?? ""));
      const rateLabel =
        Number.isFinite(tasaNum) && tasaNum > 0
          ? `Tasa BCV (${monedaTrabajo}): ${tasaNum.toLocaleString("es-VE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs.`
          : "Tasa BCV: No disponible";

      const kpiHtml = kpis
        .map(
          (k) =>
            `<span style="margin-right:16px;"><strong>${escapeHtml(k.label)}:</strong> ${escapeHtml(k.value)}</span>`,
        )
        .join("");

      const thHtml = headers.map((h) => `<th>${escapeHtml(h)}</th>`).join("");
      const trHtml =
        rows.length > 0
          ? rows
              .map(
                (r) =>
                  `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`,
              )
              .join("")
          : `<tr><td colspan="${Math.max(1, headers.length)}" style="text-align:center;color:#666;">Sin registros para mostrar</td></tr>`;

      const html = `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<style>
  body { font-family: Helvetica, Arial, sans-serif; color: #141310; margin: 0; padding: 0; }
  .header { background: #ffc107; color: #261a00; padding: 18px 24px; display: flex; justify-content: space-between; align-items: center; }
  .brand { font-size: 20px; font-weight: 700; margin: 0; }
  .subtitle { font-size: 12px; margin: 4px 0 0; }
  .meta { font-size: 10px; text-align: right; }
  .content { padding: 20px 24px; }
  .kpis { background: #fcf9f8; border: 1px solid #e6e0c9; border-radius: 8px; padding: 10px 14px; font-size: 11px; margin-bottom: 16px; color: #785900; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #785900; color: #ffffff; text-align: left; padding: 8px 10px; }
  td { border-bottom: 1px solid #e6e0c9; padding: 7px 10px; }
  tr:nth-child(even) td { background: #fcf9f8; }
  .footer { margin-top: 24px; font-size: 10px; color: #625f4d; text-align: center; }
</style>
</head>
<body>
  <div class="header">
    <div>
      <p class="brand">PanQueo</p>
      <p class="subtitle">${escapeHtml(reportTitle)}</p>
    </div>
    <div class="meta">
      <div>Generado: ${escapeHtml(new Date().toLocaleString("es-VE"))}</div>
      <div>${escapeHtml(rateLabel)}</div>
    </div>
  </div>
  <div class="content">
    ${kpiHtml ? `<div class="kpis">${kpiHtml}</div>` : ""}
    <table>
      <thead><tr>${thHtml}</tr></thead>
      <tbody>${trHtml}</tbody>
    </table>
    <div class="footer">Inversiones Dulsal Johanel C.A. · Sistema Operativo PanQueo</div>
  </div>
</body>
</html>`;

      const { uri } = await Print.printToFileAsync({ html });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) {
        await Sharing.shareAsync(uri, {
          mimeType: "application/pdf",
          dialogTitle: reportTitle,
          UTI: "com.adobe.pdf",
        });
      } else {
        showToast("PDF generado correctamente.", "success");
      }
    } catch (err: any) {
      showToast(err?.message || "No se pudo exportar el PDF.", "error");
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Reportes y Auditoría</Text>
            <Text style={styles.subtitle}>Producción, caja, mermas y trazabilidad FEFO</Text>
          </View>
          <TouchableOpacity
            onPress={handleExportPdf}
            disabled={exportingPdf}
            style={[styles.exportBtn, exportingPdf && { opacity: 0.6 }]}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Exportar reporte a PDF"
          >
            <Icon icon={FileDown} size={18} color={colors.onPrimaryContainer} />
            <Text style={styles.exportBtnText}>{exportingPdf ? "PDF..." : "PDF"}</Text>
          </TouchableOpacity>
        </View>

        {/* Tabs Pill */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tabsContent}
        >
          {tabs.map((t) => {
            const active = activeTab === t.key;
            return (
              <PressableScale
                key={t.key}
                style={[styles.tabBtn, active && styles.tabBtnActive]}
                onPress={() => setActiveTab(t.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Icon
                  icon={t.icon}
                  size={16}
                  color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
                />
                <Text style={[styles.tabText, active && styles.tabTextActive]}>
                  {t.label}
                </Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        {/* TAB 1: PRODUCCIÓN */}
        {activeTab === "produccion" && (
          <FadeInView key="produccion" style={styles.tabBody}>
            <View style={styles.kpiRowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.kpiLabelUpper}>Unidades producidas</Text>
                <Text style={styles.kpiHeroVal}>{produccion.totalProducido ?? 0}</Text>
                <Text style={styles.kpiSub}>En cocina · Listo · Entregado</Text>
              </View>
              <View style={[styles.kpiIconBox, { backgroundColor: colors.metricBg1 }]}>
                <Icon icon={BarChart3} size={22} color={colors.metricText1} />
              </View>
            </View>

            <View style={styles.surfaceCard}>
              <Text style={styles.cardSectionTitle}>Producción por receta</Text>
              {loadingProd ? (
                <View style={styles.skeletonList}>
                  <SkeletonBox height={54} radius={borderRadius.lg} />
                  <SkeletonBox height={54} radius={borderRadius.lg} />
                  <SkeletonBox height={54} radius={borderRadius.lg} />
                </View>
              ) : recetasProd.length === 0 ? (
                <View style={styles.emptyBox}>
                  <Icon icon={CakeSlice} size={32} color={colors.outline} />
                  <Text style={styles.emptyText}>Aún no hay producción registrada.</Text>
                </View>
              ) : (
                <View style={styles.barsList}>
                  <View
                    style={styles.chartWrap}
                    onLayout={(e) => {
                      const w = Math.floor(e.nativeEvent.layout.width);
                      if (w > 0 && w !== chartWidth) setChartWidth(w);
                    }}
                  >
                    <BarChart
                      data={recetasProd.slice(0, 6).map(([nombre, cantidad], idx) => {
                        const val = toNum(cantidad);
                        return {
                          value: val,
                          label: shortLabel(nombre, 8),
                          frontColor:
                            idx % 2 === 0
                              ? colors.primaryContainer
                              : colors.primary,
                          topLabelComponent: () => (
                            <Text style={[styles.chartTopVal, { color: colors.primary }]}>
                              {val}
                            </Text>
                          ),
                        };
                      })}
                      width={Math.max(180, (chartWidth || 280) - 36)}
                      height={148}
                      barWidth={26}
                      spacing={18}
                      barBorderRadius={8}
                      barBorderBottomLeftRadius={2}
                      barBorderBottomRightRadius={2}
                      noOfSections={3}
                      maxValue={Math.max(3, maxProd)}
                      yAxisThickness={0}
                      xAxisThickness={1}
                      xAxisColor={colors.borderWarm}
                      rulesColor={colors.borderWarm}
                      rulesType="dashed"
                      yAxisTextStyle={styles.chartAxisText}
                      xAxisLabelTextStyle={styles.chartXAxisText}
                      isAnimated={false}
                      hideOrigin
                    />
                  </View>

                  {recetasProd.map(([nombre, cantidad]) => {
                    const cantNum = toNum(cantidad);
                    const pct = Math.max(6, Math.round((cantNum / maxProd) * 100));
                    return (
                      <View key={nombre} style={styles.barRow}>
                        <View style={styles.barRowTop}>
                          <Text style={styles.barItemName} numberOfLines={1}>
                            {nombre}
                          </Text>
                          <Text style={styles.barItemCount}>{cantNum} uds</Text>
                        </View>
                        <View style={styles.barTrack}>
                          <View
                            style={[styles.barFill, { width: `${pct}%` as `${number}%` }]}
                          />
                        </View>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          </FadeInView>
        )}

        {/* TAB 2: AGENDA */}
        {activeTab === "agenda" && (
          <FadeInView key="agenda" style={styles.tabBody}>
            <View style={styles.agendaFilterBar}>
              <View style={styles.agendaRangeRow}>
                {AGENDA_RANGOS.map((r) => {
                  const active = agendaDias === r.dias;
                  return (
                    <PressableScale
                      key={r.dias}
                      style={[styles.rangeChip, active && styles.rangeChipActive]}
                      onPress={() => setAgendaDias(r.dias)}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                    >
                      <Text
                        style={[styles.rangeChipText, active && styles.rangeChipTextActive]}
                      >
                        {r.label}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
              <Text style={styles.agendaRangeDate}>
                {agenda.fecha_inicio || hoyISO} → {agenda.fecha_fin || finAgendaISO}
              </Text>
            </View>

            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Pedidos programados</Text>
                <Text style={styles.kpiValue}>{agenda.total_pedidos ?? 0}</Text>
                <Text style={styles.kpiSub}>Próximos {agendaDias}d</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Insumos faltantes</Text>
                <Text
                  style={[
                    styles.kpiValue,
                    { color: insumosFaltantesCount > 0 ? colors.error : colors.tertiary },
                  ]}
                >
                  {insumosFaltantesCount}
                </Text>
                <Text style={styles.kpiSub}>
                  {insumosFaltantesCount > 0 ? "Requiere reposición" : "Stock suficiente"}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Pedidos por fecha de entrega</Text>
            {loadingAgenda ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={76} radius={borderRadius.lg} />
                <SkeletonBox height={76} radius={borderRadius.lg} />
              </View>
            ) : diasAgenda.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={CalendarCheck2} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>
                  No hay pedidos programados en este rango de fechas.
                </Text>
              </View>
            ) : (
              diasAgenda.map((dia) => {
                const pedidosDia = Array.isArray(dia.pedidos) ? dia.pedidos : [];
                return (
                  <View key={dia.fecha} style={styles.surfaceCard}>
                    <View style={styles.agendaDayHeader}>
                      <Icon icon={Calendar} size={15} color={colors.primary} />
                      <Text style={styles.agendaDayTitle}>{dia.fecha}</Text>
                      <Badge label={`${pedidosDia.length}`} variant="default" />
                    </View>
                    <View style={styles.listGap}>
                      {pedidosDia.map((p) => {
                        const cli =
                          typeof p.cliente === "string"
                            ? p.cliente
                            : p.cliente
                              ? `${p.cliente.nombre || ""} ${p.cliente.apellido || ""}`.trim()
                              : "Cliente general";
                        return (
                          <TouchableOpacity
                            key={p.id_pedido}
                            style={styles.agendaPedidoCard}
                            onPress={() =>
                              navigation.navigate("DetallePedido", { pedidoId: p.id_pedido })
                            }
                            activeOpacity={0.7}
                          >
                            <View style={styles.agendaPedidoTop}>
                              <Text style={styles.agendaPedidoTitle} numberOfLines={1}>
                                #{p.id_pedido} · {cli}
                              </Text>
                              <Text style={styles.agendaPedidoEstado}>
                                {p.estado_entrega || "—"}
                              </Text>
                            </View>
                            <Text style={styles.agendaPedidoTotal}>
                              {formatDual(p.costo_total || 0)}
                            </Text>
                          </TouchableOpacity>
                        );
                      })}
                    </View>
                  </View>
                );
              })
            )}

            <Text style={styles.sectionTitle}>Explosión consolidada de insumos</Text>
            {loadingAgenda ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={64} radius={borderRadius.lg} />
              </View>
            ) : insumosAgenda.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={Package} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>Sin insumos consolidados para el período.</Text>
              </View>
            ) : (
              insumosAgenda.map((ins, idx) => {
                const faltante = toNum(ins.faltante);
                const requerido = toNum(ins.requerido);
                const disponible = toNum(ins.disponible);
                const falta = faltante > 0 || ins.suficiente === false;
                const unit = ins.unidad_medida || "";
                const covPct =
                  requerido > 0
                    ? Math.min(100, Math.max(4, Math.round((disponible / requerido) * 100)))
                    : 100;
                return (
                  <View
                    key={ins.id_ingrediente || idx}
                    style={[styles.insumoCard, falta && styles.insumoCardAlert]}
                  >
                    <View style={styles.insumoTop}>
                      <View style={styles.insumoNameRow}>
                        <Icon
                          icon={falta ? AlertTriangle : CheckCircle2}
                          size={16}
                          color={falta ? colors.error : colors.tertiary}
                        />
                        <Text style={styles.insumoName} numberOfLines={1}>
                          {ins.nombre_ing}
                        </Text>
                      </View>
                      <Badge
                        label={falta ? `Falta ${faltante} ${unit}` : "Suficiente"}
                        variant={falta ? "critical" : "success"}
                      />
                    </View>
                    <View style={styles.barTrack}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${covPct}%` as `${number}%`,
                            backgroundColor: falta ? colors.error : colors.tertiary,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.insumoMetrics}>
                      <Text style={styles.insumoMeta}>
                        Req: {requerido} {unit}
                      </Text>
                      <Text style={styles.insumoMeta}>
                        Disp: {disponible} {unit}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </FadeInView>
        )}

        {/* TAB 3: CIERRE DE CAJA */}
        {activeTab === "cierre" && isAdmin && (
          <FadeInView key="cierre" style={styles.tabBody}>
            <View style={styles.kpiRowCard}>
              <View style={{ flex: 1 }}>
                <Text style={styles.kpiLabelUpper}>Recaudado hoy ({cierre.fecha || hoyISO})</Text>
                <Text style={styles.kpiHeroVal} numberOfLines={2} adjustsFontSizeToFit>
                  {formatDual(cierre.total_usd || 0)}
                </Text>
                {toNum(cierre.total_bs_estimado) > 0 ? (
                  <Text style={styles.kpiSub}>
                    Estimado BCV: Bs {toNum(cierre.total_bs_estimado).toFixed(2)}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.kpiIconBox, { backgroundColor: colors.metricBg4 }]}>
                <Icon icon={Receipt} size={22} color={colors.metricText4} />
              </View>
            </View>

            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Pagos registrados</Text>
                <Text style={styles.kpiValue}>
                  {cierre.cantidad_pagos ?? pagosCierre.length}
                </Text>
                <Text style={styles.kpiSub}>Movimientos del día</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Métodos activos</Text>
                <Text style={styles.kpiValue}>{porMetodoCierre.length}</Text>
                <Text style={styles.kpiSub}>Canales de cobro</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Desglose por método y moneda</Text>
            {loadingCierre ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={64} radius={borderRadius.lg} />
                <SkeletonBox height={64} radius={borderRadius.lg} />
              </View>
            ) : porMetodoCierre.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={Receipt} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>No se han registrado pagos el día de hoy.</Text>
              </View>
            ) : (
              <>
                {pieMetodosData.length > 0 && (
                  <View style={styles.surfaceCard}>
                    <Text style={styles.cardSectionTitle}>Distribución por método de pago</Text>
                    <View style={styles.donutWrap}>
                      <PieChart
                        data={pieMetodosData}
                        donut
                        radius={68}
                        innerRadius={44}
                        innerCircleColor={colors.surfaceContainerLowest}
                        centerLabelComponent={() => (
                          <View style={styles.donutCenter}>
                            <Text style={styles.donutCenterVal}>
                              ${pieMetodosTotal.toFixed(2)}
                            </Text>
                            <Text style={styles.donutCenterSub}>Total USD</Text>
                          </View>
                        )}
                      />
                      <View style={styles.donutLegend}>
                        {pieMetodosData.map((d) => {
                          const pct =
                            pieMetodosTotal > 0
                              ? Math.round((d.value / pieMetodosTotal) * 100)
                              : 0;
                          return (
                            <View key={d.label} style={styles.donutLegendRow}>
                              <View
                                style={[
                                  styles.donutDot,
                                  { backgroundColor: d.color },
                                ]}
                              />
                              <Text style={styles.donutLegendLabel} numberOfLines={1}>
                                {d.label}
                              </Text>
                              <Text style={styles.donutLegendPct}>{pct}%</Text>
                            </View>
                          );
                        })}
                      </View>
                    </View>
                  </View>
                )}

                {porMetodoCierre.map((m, idx) => {
                  const usdVal = toNum(m.total_usd);
                  const pct = Math.max(6, Math.round((usdVal / maxMetodoUsd) * 100));
                  return (
                    <View
                      key={`${m.metodo_pago}_${m.moneda}_${idx}`}
                      style={styles.cierreMethodCard}
                    >
                      <View style={styles.cierreTopRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.cierreMethodName}>
                            {m.metodo_pago || "Método"} · {m.moneda || "USD"}
                          </Text>
                          <Text style={styles.cierreMethodMeta}>
                            {m.cantidad ?? 0} {m.cantidad === 1 ? "pago" : "pagos"}
                          </Text>
                        </View>
                        <View style={styles.cierreMethodRight}>
                          <Text style={styles.cierreMethodOrig}>
                            {formatMontoMoneda(m.total_original ?? m.total_usd, m.moneda || "USD")}
                          </Text>
                          {m.moneda && m.moneda !== "USD" ? (
                            <Text style={styles.cierreMethodUsd}>
                              ≈ ${usdVal.toFixed(2)}
                            </Text>
                          ) : null}
                        </View>
                      </View>
                      <View style={styles.barTrack}>
                        <View
                          style={[styles.barFill, { width: `${pct}%` as `${number}%` }]}
                        />
                      </View>
                    </View>
                  );
                })}
              </>
            )}

            <Text style={styles.sectionTitle}>Pagos del día ({pagosCierre.length})</Text>
            {loadingCierre ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={60} radius={borderRadius.lg} />
              </View>
            ) : pagosCierre.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={Banknote} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>Sin movimientos de caja registrados hoy.</Text>
              </View>
            ) : (
              pagosCierre.map((p, idx) => (
                <View key={p.id_pago || idx} style={styles.cierrePagoRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.cierreMethodName}>
                      {p.id_pedido ? `Pedido #${p.id_pedido} · ` : ""}
                      {p.metodo_pago || "Pago"}
                    </Text>
                    <Text style={styles.cierreMethodMeta}>
                      {p.moneda || "USD"}
                      {p.referencia ? ` · Ref: ${p.referencia}` : ""}
                      {p.Usuario?.nombre ? ` · ${p.Usuario.nombre}` : ""}
                    </Text>
                  </View>
                  <View style={styles.cierreMethodRight}>
                    <Text style={styles.cierreMethodOrig}>
                      {formatMontoMoneda(p.monto_original ?? p.monto_usd, p.moneda || "USD")}
                    </Text>
                    {p.moneda && p.moneda !== "USD" ? (
                      <Text style={styles.cierreMethodUsd}>
                        ≈ ${toNum(p.monto_usd).toFixed(2)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 4: MERMAS */}
        {activeTab === "mermas" && (
          <FadeInView key="mermas" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Lotes vencidos</Text>
                <Text style={[styles.kpiValue, { color: colors.error }]}>
                  {mermas.totalLotesVencidos ?? 0}
                </Text>
                <Text style={styles.kpiSub}>Con stock actual</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Cantidad perdida</Text>
                <Text style={[styles.kpiValue, { color: colors.error }]}>
                  {toNum(mermas.mermaTotal)}
                </Text>
                <Text style={styles.kpiSub}>Unidades en riesgo</Text>
              </View>
            </View>

            <View style={styles.valueAtRiskBox}>
              <Text style={styles.valueAtRiskLabel}>Valor financiero en riesgo</Text>
              <Text style={styles.valueAtRiskAmount} numberOfLines={2} adjustsFontSizeToFit>
                {formatDual(mermas.mermaValorEstimado || 0)}
              </Text>
              <Text style={styles.valueAtRiskSub}>Según precio de compra de los lotes</Text>
            </View>

            {!loadingMermas && topMermasBarData.length > 0 && (
              <View style={styles.surfaceCard}>
                <Text style={styles.cardSectionTitle}>Mermas por insumo / lote</Text>
                <View
                  style={styles.chartWrap}
                  onLayout={(e) => {
                    const w = Math.floor(e.nativeEvent.layout.width);
                    if (w > 0 && w !== chartWidth) setChartWidth(w);
                  }}
                >
                  <BarChart
                    data={topMermasBarData}
                    width={Math.max(180, (chartWidth || 280) - 36)}
                    height={140}
                    barWidth={26}
                    spacing={18}
                    barBorderRadius={8}
                    barBorderBottomLeftRadius={2}
                    barBorderBottomRightRadius={2}
                    noOfSections={3}
                    maxValue={Math.max(3, maxMermaVal)}
                    yAxisThickness={0}
                    xAxisThickness={1}
                    xAxisColor={colors.borderWarm}
                    rulesColor={colors.borderWarm}
                    rulesType="dashed"
                    yAxisTextStyle={styles.chartAxisText}
                    xAxisLabelTextStyle={styles.chartXAxisText}
                    isAnimated={false}
                    hideOrigin
                  />
                </View>
              </View>
            )}

            <Text style={styles.sectionTitle}>Detalle de lotes vencidos (FEFO)</Text>
            {loadingMermas ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={58} radius={borderRadius.lg} />
                <SkeletonBox height={58} radius={borderRadius.lg} />
              </View>
            ) : lotesVencidos.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={BadgeCheck} size={34} color={colors.tertiary} />
                <Text style={styles.emptyText}>
                  Sin mermas: ningún lote vencido tiene stock disponible.
                </Text>
              </View>
            ) : (
              lotesVencidos.map((l) => (
                <View key={l.id_lote} style={styles.mermaItemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.mermaItemName}>
                      {l.Ingrediente?.nombre_ing || `Ingrediente #${l.id_ingrediente}`}
                    </Text>
                    <Text style={styles.mermaItemMeta}>
                      Lote #{l.id_lote} · Venció: {String(l.fecha_venc || "").slice(0, 10)}
                    </Text>
                  </View>
                  <Text style={styles.mermaItemQty}>
                    {toNum(l.cantidad_actual)} {l.Ingrediente?.unidad_medida || ""}
                  </Text>
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 5: FEFO (TRAZABILIDAD) */}
        {activeTab === "trazabilidad" && (
          <FadeInView key="trazabilidad" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Consumos FIFO</Text>
                <Text style={styles.kpiValue}>{trazabilidad.totalRegistros ?? 0}</Text>
                <Text style={styles.kpiSub}>Registros</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Consumido</Text>
                <Text style={styles.kpiValue}>
                  {toNum(trazabilidad.totalConsumido)}
                </Text>
                <Text style={styles.kpiSub}>Unidades</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Violaciones</Text>
                <Text
                  style={[
                    styles.kpiValue,
                    {
                      color:
                        (trazabilidad.violacionesFEFO || 0) > 0
                          ? colors.error
                          : colors.tertiary,
                    },
                  ]}
                >
                  {trazabilidad.violacionesFEFO ?? 0}
                </Text>
                <Text style={styles.kpiSub}>FEFO</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Últimos descuentos por pedido</Text>
            {loadingTraz ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={68} radius={borderRadius.lg} />
                <SkeletonBox height={68} radius={borderRadius.lg} />
              </View>
            ) : registrosTraz.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={History} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>
                  Los consumos FEFO se registran al pasar un pedido a "En Cocina".
                </Text>
              </View>
            ) : (
              registrosTraz.map((r, i) => (
                <View key={r.id_consumo || i} style={styles.trazItemCard}>
                  <View style={styles.trazItemTop}>
                    <Text style={styles.trazItemIng}>{r.ingrediente}</Text>
                    <View style={styles.trazQtyRow}>
                      <Text style={styles.trazItemQty}>{r.cantidad_consumida}</Text>
                      {!r.fefo && (
                        <Icon icon={AlertTriangle} size={14} color={colors.error} />
                      )}
                    </View>
                  </View>
                  <View style={styles.trazItemBottom}>
                    <Text style={styles.trazItemMeta}>
                      Lote #{r.lote?.id_lote ?? "?"} · venc.{" "}
                      {r.lote?.fecha_venc ? String(r.lote.fecha_venc).slice(0, 10) : "?"}
                    </Text>
                    <Text style={styles.trazItemMeta}>
                      {r.pedido ? `Pedido #${r.pedido.id_pedido}` : "Ajuste"} ·{" "}
                      {String(r.fecha_consumo || "").slice(0, 10)}
                    </Text>
                  </View>
                  {!r.fefo && (
                    <View style={styles.fefoAlertBox}>
                      <Text style={styles.fefoAlertText}>
                        No FEFO: se omitieron lotes más antiguos (
                        {(r.lotes_mas_antiguos_omitidos || [])
                          .map((l) => (typeof l === "object" && l !== null ? l.id_lote : l))
                          .join(", ")}
                        )
                      </Text>
                    </View>
                  )}
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 6: BALANCE */}
        {activeTab === "balance" && (
          <FadeInView key="balance" style={styles.tabBody}>
            {loadingBalance ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={86} radius={borderRadius.xl} />
                <SkeletonBox height={140} radius={borderRadius.xl} />
              </View>
            ) : (
              <>
                <View style={styles.kpiRowCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.kpiLabelUpper}>Ventas totales</Text>
                    <Text style={styles.kpiHeroVal} numberOfLines={2} adjustsFontSizeToFit>
                      {formatDual(totalVentasNum)}
                    </Text>
                  </View>
                  <View style={[styles.kpiIconBox, { backgroundColor: colors.metricBg1 }]}>
                    <Icon
                      icon={Wallet}
                      size={22}
                      color={colors.metricText1}
                    />
                  </View>
                </View>

                <View style={styles.kpiGrid}>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabelUpper}>Cobrado</Text>
                    <Text
                      style={[styles.kpiValueDual, { color: colors.tertiary }]}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                    >
                      {formatDual(totalAbonadoNum)}
                    </Text>
                  </View>
                  <View style={styles.kpiCard}>
                    <Text style={styles.kpiLabelUpper}>Por cobrar</Text>
                    <Text
                      style={[styles.kpiValueDual, { color: colors.error }]}
                      numberOfLines={2}
                      adjustsFontSizeToFit
                    >
                      {formatDual(pendienteNum)}
                    </Text>
                  </View>
                </View>

                {/* Barras visuales comparativas de Balance */}
                <View style={styles.surfaceCard}>
                  <Text style={styles.cardSectionTitle}>Comparativa financiera</Text>
                  <View style={styles.barsList}>
                    {balanceBars.map((b) => {
                      const pct =
                        b.amount > 0
                          ? Math.max(6, Math.round((b.amount / maxBalanceNum) * 100))
                          : 0;
                      return (
                        <View key={b.label} style={styles.barRow}>
                          <View style={styles.barRowTop}>
                            <Text style={styles.barItemName}>{b.label}</Text>
                            <Text style={[styles.barItemCount, { color: b.textColor }]}>
                              {formatDual(b.amount)}
                            </Text>
                          </View>
                          <View style={styles.barTrack}>
                            {pct > 0 ? (
                              <View
                                style={[
                                  styles.barFill,
                                  { width: `${pct}%` as `${number}%`, backgroundColor: b.color },
                                ]}
                              />
                            ) : null}
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </View>
              </>
            )}
          </FadeInView>
        )}

        {/* TAB 7: HISTORIAL */}
        {activeTab === "historial" && (
          <FadeInView key="historial" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Entregados</Text>
                <Text style={styles.kpiValue}>{historial.length}</Text>
                <Text style={styles.kpiSub}>Historial completo</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiLabelUpper}>Valor entregado</Text>
                <Text style={styles.kpiValueDual} numberOfLines={2} adjustsFontSizeToFit>
                  {formatDual(
                    historial.reduce((s, p) => s + toNum(p.costo_total), 0),
                  )}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Pedidos entregados</Text>
            {loadingHistorial ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={64} radius={borderRadius.lg} />
                <SkeletonBox height={64} radius={borderRadius.lg} />
              </View>
            ) : historial.length === 0 ? (
              <View style={styles.emptyCard}>
                <Icon icon={ReceiptText} size={34} color={colors.outline} />
                <Text style={styles.emptyText}>Aún no hay pedidos entregados.</Text>
              </View>
            ) : (
              historial.map((p) => (
                <TouchableOpacity
                  key={p.id_pedido}
                  style={styles.histItemCard}
                  onPress={() =>
                    navigation.navigate("DetallePedido", { pedidoId: p.id_pedido })
                  }
                  activeOpacity={0.7}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histItemTitle}>
                      Pedido #{p.id_pedido} · {p.Cliente?.nombre || "Cliente general"}{" "}
                      {p.Cliente?.apellido || ""}
                    </Text>
                    <Text style={styles.histItemMeta}>
                      Entrega: {p.fecha_entrega ? String(p.fecha_entrega).slice(0, 10) : "—"} ·
                      Pago: {p.estado_pago || "—"}
                    </Text>
                  </View>
                  <Text style={styles.histItemTotal} numberOfLines={2}>
                    {formatDual(p.costo_total || 0)}
                  </Text>
                </TouchableOpacity>
              ))
            )}
          </FadeInView>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 48, gap: spacing.md },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      justifyContent: "center",
      alignItems: "flex-start",
    },
    exportBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    exportBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    tabsContent: { gap: 8, paddingVertical: 2 },
    tabBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      minHeight: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    tabBtnActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    tabText: {
      ...typography.labelCaption,
      fontFamily: fonts.interSemiBold,
      fontSize: 12.5,
      color: colors.onSurfaceVariant,
    },
    tabTextActive: { color: colors.onPrimaryContainer, fontFamily: fonts.interBold },
    tabBody: { gap: spacing.sm },
    skeletonList: { gap: spacing.xs },
    sectionTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: "uppercase",
      marginTop: 4,
    },
    surfaceCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      gap: 10,
      ...(isDark ? {} : shadows.sm),
    },
    cardSectionTitle: {
      ...typography.titleSm,
      color: colors.onSurface,
      fontSize: 15,
    },
    kpiRowCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      ...(isDark ? {} : shadows.sm),
    },
    kpiIconBox: {
      width: 42,
      height: 42,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    kpiHeroVal: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.primary,
      fontSize: 22,
      marginTop: 2,
    },
    kpiGrid: { flexDirection: "row", gap: 8 },
    kpiCard: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLowest,
      padding: 12,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: "center",
      gap: 3,
      ...(isDark ? {} : shadows.sm),
    },
    kpiLabelUpper: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
      textTransform: "uppercase",
      textAlign: "center",
    },
    kpiValue: {
      ...typography.headlineMd,
      ...tabularNums,
      fontSize: 20,
      color: colors.primary,
      textAlign: "center",
    },
    kpiValueDual: {
      ...typography.titleSm,
      ...tabularNums,
      fontSize: 14,
      color: colors.primary,
      textAlign: "center",
    },
    kpiSub: {
      ...typography.metadata,
      ...tabularNums,
      fontSize: 11,
      color: colors.onSurfaceVariant,
      textAlign: "center",
    },
    barsList: { gap: 10 },
    chartWrap: {
      marginVertical: 4,
      overflow: "hidden",
    },
    chartTopVal: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interBold,
      fontSize: 10.5,
      marginBottom: 4,
    },
    chartAxisText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
    },
    chartXAxisText: {
      ...typography.metadata,
      fontFamily: fonts.interMedium,
      color: colors.onSurfaceVariant,
      fontSize: 10,
    },
    donutWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
      flexWrap: "wrap",
    },
    donutCenter: {
      alignItems: "center",
      justifyContent: "center",
    },
    donutCenterVal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
    },
    donutCenterSub: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 9.5,
    },
    donutLegend: {
      flex: 1,
      minWidth: 120,
      gap: 6,
    },
    donutLegendRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    donutDot: {
      width: 9,
      height: 9,
      borderRadius: 5,
    },
    donutLegendLabel: {
      ...typography.metadata,
      fontFamily: fonts.interMedium,
      color: colors.onSurface,
      fontSize: 11.5,
      flex: 1,
    },
    donutLegendPct: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.primary,
      fontSize: 11,
    },
    barRow: { gap: 5 },
    barRowTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    barItemName: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      fontSize: 13,
      flex: 1,
    },
    barItemCount: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 12.5,
    },
    barTrack: {
      height: 9,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
      overflow: "hidden",
    },
    barFill: {
      height: "100%",
      backgroundColor: colors.primaryContainer,
      borderRadius: borderRadius.full,
    },
    agendaFilterBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      flexWrap: "wrap",
      gap: 8,
    },
    agendaRangeRow: { flexDirection: "row", gap: 8 },
    rangeChip: {
      minHeight: 40,
      paddingHorizontal: 14,
      justifyContent: "center",
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    rangeChipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    rangeChipText: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    rangeChipTextActive: { color: colors.onPrimaryContainer },
    agendaRangeDate: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    agendaDayHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    agendaDayTitle: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13.5,
      flex: 1,
    },
    listGap: { gap: 8 },
    agendaPedidoCard: {
      backgroundColor: colors.surfaceContainerLow,
      padding: 12,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 4,
    },
    agendaPedidoTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    agendaPedidoTitle: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
      flex: 1,
    },
    agendaPedidoEstado: {
      ...typography.labelCaption,
      color: colors.primary,
      fontSize: 11,
    },
    agendaPedidoTotal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 12.5,
    },
    insumoCard: {
      backgroundColor: colors.surfaceContainerLowest,
      padding: 12,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 6,
    },
    insumoCardAlert: {
      backgroundColor: colors.errorContainer,
      borderColor: colors.metricBorder2,
    },
    insumoTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    insumoNameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flex: 1,
    },
    insumoName: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13,
      flex: 1,
    },
    insumoMetrics: {
      flexDirection: "row",
      justifyContent: "space-between",
    },
    insumoMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    cierreMethodCard: {
      backgroundColor: colors.surfaceContainerLowest,
      padding: 12,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 8,
    },
    cierreTopRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    cierrePagoRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.surfaceContainerLowest,
      padding: 12,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    cierreMethodName: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
    },
    cierreMethodMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
      marginTop: 2,
    },
    cierreMethodRight: { alignItems: "flex-end" },
    cierreMethodOrig: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13,
    },
    cierreMethodUsd: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    valueAtRiskBox: {
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      alignItems: "center",
      gap: 3,
    },
    valueAtRiskLabel: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      color: colors.onErrorContainer,
      textTransform: "uppercase",
    },
    valueAtRiskAmount: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontSize: 19,
    },
    valueAtRiskSub: {
      ...typography.metadata,
      color: colors.onErrorContainer,
      fontSize: 11,
    },
    mermaItemCard: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
      padding: 12,
      backgroundColor: colors.errorContainer,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
    },
    mermaItemName: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onErrorContainer,
    },
    mermaItemMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontSize: 11.5,
    },
    mermaItemQty: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontSize: 13,
    },
    trazItemCard: {
      backgroundColor: colors.surfaceContainerLowest,
      padding: 12,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 4,
    },
    trazItemTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    trazQtyRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    trazItemIng: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
    },
    trazItemQty: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 12.5,
    },
    trazItemBottom: { flexDirection: "row", justifyContent: "space-between", gap: 8 },
    trazItemMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    fefoAlertBox: {
      backgroundColor: colors.errorContainer,
      padding: 8,
      borderRadius: borderRadius.md,
      marginTop: 4,
    },
    fefoAlertText: {
      ...typography.metadata,
      fontFamily: fonts.interSemiBold,
      color: colors.onErrorContainer,
      fontSize: 11,
    },
    emptyBox: {
      padding: spacing.lg,
      alignItems: "center",
      gap: 6,
    },
    emptyCard: {
      padding: spacing.xl,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 8,
    },
    emptyText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: "center",
    },
    histItemCard: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
      minHeight: 60,
      padding: 12,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    histItemTitle: {
      ...typography.bodySm,
      fontFamily: fonts.interBold,
      ...tabularNums,
      color: colors.onSurface,
    },
    histItemMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
      marginTop: 2,
    },
    histItemTotal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 12.5,
      flexShrink: 1,
      maxWidth: "45%",
      textAlign: "right",
    },
  });
