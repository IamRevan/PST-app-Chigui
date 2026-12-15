import { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  tabularNums,
} from "../../lib/theme";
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

const BASE_TABS = [
  { key: "produccion", label: "Producción", icon: "precision-manufacturing" },
  { key: "agenda", label: "Agenda", icon: "event-note" },
  { key: "cierre", label: "Cierre Caja", icon: "point-of-sale", adminOnly: true },
  { key: "mermas", label: "Mermas", icon: "warning-amber" },
  { key: "trazabilidad", label: "Trazabilidad FEFO", icon: "history" },
  { key: "balance", label: "Balance", icon: "account-balance-wallet" },
  { key: "historial", label: "Historial", icon: "receipt-long" },
];

const formatMontoMoneda = (monto, moneda) => {
  const n = parseFloat(monto || 0);
  if (moneda === "Bs") return `Bs ${n.toFixed(2)}`;
  if (moneda === "EUR") return `€${n.toFixed(2)}`;
  return `$${n.toFixed(2)}`;
};

export const ReportesScreen = ({ navigation }) => {
  const [activeTab, setActiveTab] = useState("produccion");
  const [refreshing, setRefreshing] = useState(false);

  const { user } = useAuth();
  const rolUsuario = String(user?.rol || "").toLowerCase();
  const isAdmin = rolUsuario === "admin" || rolUsuario === "desarrollador";
  const tabs = BASE_TABS.filter((t) => !t.adminOnly || isAdmin);

  const hoyISO = hoyLocalISO();
  const finAgendaISO = hoyLocalISO(6);

  const { data: rawProd, loading: loadingProd, refetch: refetchProd } = useReportesProduccion();
  const { data: rawMermas, loading: loadingMermas, refetch: refetchMermas } = useReportesMermas();
  const { data: rawTraz, loading: loadingTraz, refetch: refetchTraz } = useReportesTrazabilidad();
  const { data: rawBalance, loading: loadingBalance, refetch: refetchBalance } = useReportesBalance();
  const { data: rawHistorial, loading: loadingHistorial, refetch: refetchHistorial } = usePedidosEntregados();
  const { data: rawCierre, loading: loadingCierre, refetch: refetchCierre } = useReportesCierreCaja(hoyISO, isAdmin);
  const { data: rawAgenda, loading: loadingAgenda, refetch: refetchAgenda } = useReportesAgendaProduccion(hoyISO, finAgendaISO);

  const { formatDual } = useCurrency();

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const jobs = [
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
  }, [refetchProd, refetchMermas, refetchTraz, refetchBalance, refetchHistorial, refetchAgenda, refetchCierre, isAdmin]);

  const produccion = rawProd || {};
  const mermas = rawMermas || {};
  const trazabilidad = rawTraz || {};
  const balance = rawBalance || {};
  const cierre = rawCierre || {};
  const agenda = rawAgenda || {};
  const historial = Array.isArray(rawHistorial)
    ? rawHistorial
    : (rawHistorial?.pedidos || []);

  const porMetodoCierre = Array.isArray(cierre.por_metodo) ? cierre.por_metodo : [];
  const pagosCierre = Array.isArray(cierre.pagos) ? cierre.pagos : [];
  const diasAgenda = Array.isArray(agenda.dias) ? agenda.dias : [];
  const insumosAgenda = Array.isArray(agenda.insumos_consolidados) ? agenda.insumos_consolidados : [];
  const insumosFaltantesCount = insumosAgenda.filter((ins) => parseFloat(ins.faltante || 0) > 0).length;

  const recetasProd = Object.entries(produccion.producidosPorReceta || {}).sort(
    (a, b) => b[1] - a[1],
  );
  const maxProd = Math.max(1, ...recetasProd.map((r) => r[1]));

  const lotesVencidos = Array.isArray(mermas.lotes) ? mermas.lotes : [];
  const registrosTraz = Array.isArray(trazabilidad.registros) ? trazabilidad.registros : [];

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
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View>
            <Text style={styles.title}>Reportes y Auditoría</Text>
            <Text style={styles.subtitle}>Producción, mermas e historial FEFO/FIFO</Text>
          </View>
        </View>

        {/* Barra horizontal de pestañas */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.tabsContainer}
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
                <MaterialIcons
                  name={t.icon}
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
            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>{produccion.totalProducido ?? 0}</Text>
                <Text style={styles.kpiLabel}>Unidades Producidas</Text>
                <Text style={styles.kpiSub}>Listo · Cocina · Entregado</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Producción por Receta</Text>
            {loadingProd ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={58} radius={borderRadius.md} />
                <SkeletonBox height={58} radius={borderRadius.md} />
                <SkeletonBox height={58} radius={borderRadius.md} />
              </View>
            ) : recetasProd.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="cake" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>Aún no hay producción registrada.</Text>
              </View>
            ) : (
              recetasProd.map(([nombre, cantidad]) => {
                const porcentaje = Math.round((cantidad / maxProd) * 100);
                return (
                  <View key={nombre} style={styles.barItemCard}>
                    <View style={styles.barItemHeader}>
                      <Text style={styles.barItemName}>{nombre}</Text>
                      <Text style={styles.barItemCount}>{cantidad} uds</Text>
                    </View>
                    <View style={styles.barBg}>
                      <View style={[styles.barFill, { width: `${porcentaje}%` }]} />
                    </View>
                  </View>
                );
              })
            )}
          </FadeInView>
        )}

        {/* TAB: AGENDA DE PRODUCCIÓN (PRÓXIMOS 7 DÍAS) */}
        {activeTab === "agenda" && (
          <FadeInView key="agenda" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>{agenda.total_pedidos ?? 0}</Text>
                <Text style={styles.kpiLabel}>Pedidos (7 días)</Text>
                <Text style={styles.kpiSub}>
                  {agenda.fecha_inicio || hoyISO} al {agenda.fecha_fin || finAgendaISO}
                </Text>
              </View>
              <View style={styles.kpiCard}>
                <Text
                  style={[
                    styles.kpiValue,
                    { color: insumosFaltantesCount > 0 ? colors.error : colors.tertiary },
                  ]}
                >
                  {insumosFaltantesCount}
                </Text>
                <Text style={styles.kpiLabel}>Insumos Faltantes</Text>
                <Text style={styles.kpiSub}>
                  {insumosFaltantesCount > 0 ? "Requiere reposición" : "Stock suficiente"}
                </Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Pedidos por Fecha de Entrega</Text>
            {loadingAgenda ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={76} radius={borderRadius.md} />
                <SkeletonBox height={76} radius={borderRadius.md} />
              </View>
            ) : diasAgenda.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="event-available" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>No hay pedidos programados para los próximos 7 días.</Text>
              </View>
            ) : (
              diasAgenda.map((dia) => {
                const pedidosDia = Array.isArray(dia.pedidos) ? dia.pedidos : [];
                return (
                  <View key={dia.fecha} style={styles.agendaDayBlock}>
                    <View style={styles.agendaDayHeader}>
                      <MaterialIcons name="calendar-today" size={14} color={colors.primary} />
                      <Text style={styles.agendaDayTitle}>{dia.fecha}</Text>
                      <Text style={styles.agendaDayCount}>
                        {pedidosDia.length} {pedidosDia.length === 1 ? "pedido" : "pedidos"}
                      </Text>
                    </View>
                    {pedidosDia.map((p) => {
                      const items = Array.isArray(p.items) ? p.items : [];
                      return (
                        <TouchableOpacity
                          key={p.id_pedido}
                          style={styles.agendaPedidoCard}
                          onPress={() => navigation.navigate("DetallePedido", { pedidoId: p.id_pedido })}
                          activeOpacity={0.7}
                        >
                          <View style={styles.agendaPedidoTop}>
                            <Text style={styles.agendaPedidoTitle}>
                              Pedido #{p.id_pedido} · {p.cliente || "Cliente general"}
                            </Text>
                            <Text style={styles.agendaPedidoEstado}>{p.estado_entrega || "—"}</Text>
                          </View>
                          {items.length > 0 ? (
                            <Text style={styles.agendaPedidoItems} numberOfLines={2}>
                              {items
                                .map((it) => `${it.cantidad ?? it.porciones ?? 1}x ${it.receta || it.nombre_receta || "Receta"}`)
                                .join(" · ")}
                            </Text>
                          ) : null}
                          <Text style={styles.agendaPedidoTotal}>
                            {formatDual(p.costo_total || 0)}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                );
              })
            )}

            <Text style={styles.sectionTitle}>Insumos Consolidados</Text>
            {loadingAgenda ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={64} radius={borderRadius.md} />
                <SkeletonBox height={64} radius={borderRadius.md} />
              </View>
            ) : insumosAgenda.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="inventory-2" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>Sin insumos consolidados para el período.</Text>
              </View>
            ) : (
              insumosAgenda.map((ins, idx) => {
                const faltante = parseFloat(ins.faltante || 0);
                const falta = faltante > 0 || ins.suficiente === false;
                const unit = ins.unidad_medida || "";
                return (
                  <View
                    key={ins.id_ingrediente || idx}
                    style={[styles.insumoCard, falta && styles.insumoCardAlert]}
                  >
                    <View style={styles.insumoTop}>
                      <View style={styles.insumoNameRow}>
                        <MaterialIcons
                          name={falta ? "warning-amber" : "check-circle"}
                          size={16}
                          color={falta ? colors.error : colors.tertiary}
                        />
                        <Text style={styles.insumoName}>{ins.nombre_ing}</Text>
                      </View>
                      <Text style={[styles.insumoStatus, falta ? styles.insumoStatusErr : styles.insumoStatusOk]}>
                        {falta ? `Falta ${faltante} ${unit}` : "Suficiente"}
                      </Text>
                    </View>
                    <View style={styles.insumoMetrics}>
                      <Text style={styles.insumoMeta}>
                        Requerido: {parseFloat(ins.requerido || 0)} {unit}
                      </Text>
                      <Text style={styles.insumoMeta}>
                        Disponible: {parseFloat(ins.disponible || 0)} {unit}
                      </Text>
                    </View>
                  </View>
                );
              })
            )}
          </FadeInView>
        )}

        {/* TAB: CIERRE DE CAJA (SOLO ADMIN / DESARROLLADOR) */}
        {activeTab === "cierre" && isAdmin && (
          <FadeInView key="cierre" style={styles.tabBody}>
            <View style={styles.revenueCard}>
              <Text style={styles.revenueLabel}>Recaudado Hoy ({cierre.fecha || hoyISO})</Text>
              <Text style={styles.revenueValue} numberOfLines={2} adjustsFontSizeToFit>
                {formatDual(cierre.total_usd || 0)}
              </Text>
              {parseFloat(cierre.total_bs_estimado || 0) > 0 ? (
                <Text style={styles.cierreBsSub}>
                  Estimado BCV: Bs {parseFloat(cierre.total_bs_estimado || 0).toFixed(2)}
                </Text>
              ) : null}
            </View>

            <View style={styles.kpiRow}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>{cierre.cantidad_pagos ?? pagosCierre.length}</Text>
                <Text style={styles.kpiLabel}>Pagos Registrados</Text>
                <Text style={styles.kpiSub}>Cierre diario VET</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Desglose por Método y Moneda</Text>
            {loadingCierre ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={60} radius={borderRadius.md} />
                <SkeletonBox height={60} radius={borderRadius.md} />
              </View>
            ) : porMetodoCierre.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="point-of-sale" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>No se han registrado pagos el día de hoy.</Text>
              </View>
            ) : (
              porMetodoCierre.map((m, idx) => (
                <View key={`${m.metodo_pago}_${m.moneda}_${idx}`} style={styles.cierreMethodCard}>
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
                        ≈ ${parseFloat(m.total_usd || 0).toFixed(2)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}

            <Text style={styles.sectionTitle}>Pagos del Día ({pagosCierre.length})</Text>
            {loadingCierre ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={60} radius={borderRadius.md} />
                <SkeletonBox height={60} radius={borderRadius.md} />
              </View>
            ) : pagosCierre.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="payments" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>Sin movimientos de caja registrados hoy.</Text>
              </View>
            ) : (
              pagosCierre.map((p, idx) => (
                <View key={p.id_pago || idx} style={styles.cierreMethodCard}>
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
                        ≈ ${parseFloat(p.monto_usd || 0).toFixed(2)}
                      </Text>
                    ) : null}
                  </View>
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 2: MERMAS */}
        {activeTab === "mermas" && (
          <FadeInView key="mermas" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={[styles.kpiValue, { color: colors.error }]}>
                  {mermas.totalLotesVencidos ?? 0}
                </Text>
                <Text style={styles.kpiLabel}>Lotes Vencidos</Text>
                <Text style={styles.kpiSub}>Con stock actual</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={[styles.kpiValue, { color: colors.error }]}>
                  {parseFloat(mermas.mermaTotal ?? 0)}
                </Text>
                <Text style={styles.kpiLabel}>Cantidad Perdida</Text>
                <Text style={styles.kpiSub}>Unidades en riesgo</Text>
              </View>
            </View>

            <View style={styles.valueAtRiskBox}>
              <Text style={styles.valueAtRiskLabel}>Valor Financiero en Riesgo</Text>
              <Text style={styles.valueAtRiskAmount} numberOfLines={2} adjustsFontSizeToFit>
                {formatDual(mermas.mermaValorEstimado || 0)}
              </Text>
              <Text style={styles.valueAtRiskSub}>Según precio de compra de los lotes</Text>
            </View>

            <Text style={styles.sectionTitle}>Detalle de Lotes Vencidos (FEFO)</Text>
            {loadingMermas ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={58} radius={borderRadius.md} />
                <SkeletonBox height={58} radius={borderRadius.md} />
              </View>
            ) : lotesVencidos.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="verified" size={36} color={colors.tertiary} />
                <Text style={styles.emptyText}>Sin mermas: ningún lote vencido con stock disponible.</Text>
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
                    {parseFloat(l.cantidad_actual)} {l.Ingrediente?.unidad_medida || ""}
                  </Text>
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 3: TRAZABILIDAD FEFO */}
        {activeTab === "trazabilidad" && (
          <FadeInView key="trazabilidad" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>{trazabilidad.totalRegistros ?? 0}</Text>
                <Text style={styles.kpiLabel}>Descuentos FIFO</Text>
                <Text style={styles.kpiSub}>Pedidos procesados</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>
                  {parseFloat(trazabilidad.totalConsumido ?? 0)}
                </Text>
                <Text style={styles.kpiLabel}>Uds Consumidas</Text>
                <Text style={styles.kpiSub}>Materia prima usada</Text>
              </View>
              <View style={styles.kpiCard}>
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
                <Text style={styles.kpiLabel}>Violaciones FEFO</Text>
                <Text style={styles.kpiSub}>Lote no más antiguo</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Últimos Descuentos por Pedido (Auditoría)</Text>
            {loadingTraz ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={68} radius={borderRadius.md} />
                <SkeletonBox height={68} radius={borderRadius.md} />
              </View>
            ) : registrosTraz.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="history" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>
                  Sin consumos registrados aún: se generan automáticamente al pasar un pedido a "En Cocina".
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
                        <MaterialIcons name="warning-amber" size={14} color={colors.error} />
                      )}
                    </View>
                  </View>
                  <View style={styles.trazItemBottom}>
                    <Text style={styles.trazItemMeta}>
                      Lote #{r.lote?.id_lote ?? "?"} · venc. {r.lote?.fecha_venc ? String(r.lote.fecha_venc).slice(0, 10) : "?"}
                    </Text>
                    <Text style={styles.trazItemMeta}>
                      {r.pedido ? `Pedido #${r.pedido.id_pedido}` : "Ajuste"} · {String(r.fecha_consumo || "").slice(0, 10)}
                    </Text>
                  </View>
                  {!r.fefo && (
                    <View style={styles.fefoAlertBox}>
                      <Text style={styles.fefoAlertText}>
                        No FEFO: se omitieron lotes más antiguos (
                        {(r.lotes_mas_antiguos_omitidos || []).map((l) => l.id_lote || l).join(", ")}
                        )
                      </Text>
                    </View>
                  )}
                </View>
              ))
            )}
          </FadeInView>
        )}

        {/* TAB 4: BALANCE */}
        {activeTab === "balance" && (
          <FadeInView key="balance" style={styles.tabBody}>
            <View style={styles.revenueCard}>
              <Text style={styles.revenueLabel}>Ingresos Totales Cobrados</Text>
              <Text style={styles.revenueValue} numberOfLines={2} adjustsFontSizeToFit>
                {formatDual(balance.totalAbonado || 0)}
              </Text>
            </View>

            <View style={styles.kpiRow}>
              <View style={[styles.kpiCard, { borderColor: `${colors.error}40` }]}>
                <Text
                  style={[styles.kpiValue, { color: colors.error }]}
                  numberOfLines={2}
                  adjustsFontSizeToFit
                >
                  {formatDual(balance.balancePendiente || 0)}
                </Text>
                <Text style={styles.kpiLabel}>Pendiente por Cobrar</Text>
                <Text style={styles.kpiSub}>Pedidos abonados o pendientes</Text>
              </View>
            </View>
          </FadeInView>
        )}

        {/* TAB 5: HISTORIAL DE PEDIDOS */}
        {activeTab === "historial" && (
          <FadeInView key="historial" style={styles.tabBody}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValue}>{historial.length}</Text>
                <Text style={styles.kpiLabel}>Pedidos Entregados</Text>
                <Text style={styles.kpiSub}>Historial completo</Text>
              </View>
              <View style={styles.kpiCard}>
                <Text style={styles.kpiValueDual} numberOfLines={2} adjustsFontSizeToFit>
                  {formatDual(
                    historial.reduce(
                      (s, p) => s + (parseFloat(p.costo_total || 0) || 0),
                      0,
                    ),
                  )}
                </Text>
                <Text style={styles.kpiLabel}>Valor Entregado</Text>
                <Text style={styles.kpiSub}>Suma de pedidos</Text>
              </View>
            </View>

            <Text style={styles.sectionTitle}>Historial de Pedidos</Text>
            {loadingHistorial ? (
              <View style={styles.skeletonList}>
                <SkeletonBox height={64} radius={borderRadius.md} />
                <SkeletonBox height={64} radius={borderRadius.md} />
              </View>
            ) : historial.length === 0 ? (
              <View style={styles.emptyCard}>
                <MaterialIcons name="receipt-long" size={36} color={colors.outline} />
                <Text style={styles.emptyText}>Aún no hay pedidos entregados.</Text>
              </View>
            ) : (
              historial.map((p) => (
                <View key={p.id_pedido} style={styles.histItemCard}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.histItemTitle}>
                      Pedido #{p.id_pedido} · {p.Cliente?.nombre || "Cliente general"}{" "}
                      {p.Cliente?.apellido || ""}
                    </Text>
                    <Text style={styles.histItemMeta}>
                      Entrega:{" "}
                      {p.fecha_entrega ? String(p.fecha_entrega).slice(0, 10) : "—"} · Pago:{" "}
                      {p.estado_pago || "—"}
                    </Text>
                  </View>
                  <Text style={styles.histItemTotal} numberOfLines={2}>
                    {formatDual(p.costo_total || 0)}
                  </Text>
                </View>
              ))
            )}
          </FadeInView>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    paddingTop: 4,
    marginBottom: spacing.xs,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "flex-start",
  },
  title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
  subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  tabsContainer: { marginVertical: 4 },
  tabsContent: { gap: 6 },
  tabBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  tabBtnActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  tabText: { ...typography.labelCaption, fontFamily: fonts.interSemiBold, fontSize: 12, color: colors.onSurfaceVariant },
  tabTextActive: { color: colors.onPrimaryContainer, fontFamily: fonts.interBold },
  tabBody: { gap: spacing.md },
  skeletonList: { gap: spacing.xs },
  sectionTitle: {
    ...typography.labelBold,
    color: colors.primary,
    fontSize: 12,
    textTransform: "uppercase",
    marginTop: spacing.xs,
  },
  kpiRow: { flexDirection: "row", gap: spacing.sm },
  kpiGrid: { flexDirection: "row", gap: spacing.xs },
  kpiCard: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: "center",
    gap: 2,
  },
  kpiValue: { ...typography.headlineMd, ...tabularNums, fontSize: 20, color: colors.primary, textAlign: "center" },
  kpiValueDual: { ...typography.titleSm, ...tabularNums, fontSize: 15, color: colors.primary, textAlign: "center" },
  kpiLabel: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.onSurface, fontSize: 11 },
  kpiSub: { ...typography.metadata, fontSize: 10, color: colors.onSurfaceVariant, textAlign: "center" },
  barItemCard: {
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 6,
  },
  barItemHeader: { flexDirection: "row", justifyContent: "space-between" },
  barItemName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface, flex: 1 },
  barItemCount: { ...typography.labelBold, ...tabularNums, color: colors.primary, fontSize: 13 },
  barBg: {
    height: 8,
    borderRadius: borderRadius.full,
    backgroundColor: `${colors.primaryContainer}30`,
    overflow: "hidden",
  },
  barFill: {
    height: "100%",
    backgroundColor: colors.primaryContainer,
    borderRadius: borderRadius.full,
  },
  valueAtRiskBox: {
    backgroundColor: "rgba(255,82,82,0.08)",
    borderWidth: 1,
    borderColor: "rgba(255,82,82,0.25)",
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    alignItems: "center",
    gap: 2,
  },
  valueAtRiskLabel: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.error, textTransform: "uppercase" },
  valueAtRiskAmount: { ...typography.headlineMd, ...tabularNums, color: colors.error, fontSize: 18 },
  valueAtRiskSub: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  mermaItemCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 10,
    backgroundColor: "rgba(255,138,128,0.08)",
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: "rgba(255,138,128,0.2)",
  },
  mermaItemName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface },
  mermaItemMeta: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  mermaItemQty: { ...typography.labelBold, ...tabularNums, color: colors.error, fontSize: 13 },
  trazItemCard: {
    backgroundColor: colors.surfaceContainerLowest,
    padding: 10,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 4,
  },
  trazItemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  trazQtyRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  trazItemIng: { ...typography.bodySm, color: colors.onSurface },
  trazItemQty: { ...typography.labelBold, ...tabularNums, color: colors.primary, fontSize: 12 },
  trazItemBottom: { flexDirection: "row", justifyContent: "space-between" },
  trazItemMeta: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  fefoAlertBox: {
    backgroundColor: "rgba(255,82,82,0.1)",
    padding: 6,
    borderRadius: borderRadius.sm,
    marginTop: 2,
  },
  fefoAlertText: { ...typography.metadata, fontFamily: fonts.interSemiBold, color: colors.error, fontSize: 10 },
  revenueCard: {
    backgroundColor: `${colors.primaryContainer}25`,
    padding: spacing.lg,
    borderRadius: borderRadius.xl,
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: colors.primaryContainer,
  },
  revenueLabel: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.primary, textTransform: "uppercase" },
  revenueValue: { ...typography.headlineMd, ...tabularNums, color: colors.primary, fontSize: 24 },
  emptyCard: {
    padding: spacing.xl,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 8,
  },
  emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
  histItemCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    padding: 10,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  histItemTitle: { ...typography.bodySm, fontFamily: fonts.interBold, color: colors.onSurface },
  histItemMeta: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11, marginTop: 2 },
  histItemTotal: {
    ...typography.labelBold,
    ...tabularNums,
    color: colors.primary,
    fontSize: 12,
    flexShrink: 1,
    maxWidth: "45%",
    textAlign: "right",
  },
  cierreBsSub: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 12,
  },
  cierreMethodCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceVariant,
  },
  cierreMethodName: {
    ...typography.labelBold,
    color: colors.onSurface,
    fontSize: 13,
  },
  cierreMethodMeta: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    marginTop: 2,
  },
  cierreMethodRight: {
    alignItems: "flex-end",
  },
  cierreMethodOrig: {
    ...typography.labelBold,
    color: colors.primary,
    fontSize: 13,
  },
  cierreMethodUsd: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
  agendaDayBlock: {
    gap: spacing.xs,
  },
  agendaDayHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingVertical: 2,
  },
  agendaDayTitle: {
    ...typography.labelBold,
    color: colors.onSurface,
    fontSize: 13,
    flex: 1,
  },
  agendaDayCount: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
  agendaPedidoCard: {
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceVariant,
    gap: 4,
  },
  agendaPedidoTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.xs,
  },
  agendaPedidoTitle: {
    ...typography.labelBold,
    color: colors.onSurface,
    fontSize: 13,
    flex: 1,
  },
  agendaPedidoEstado: {
    ...typography.labelCaption,
    color: colors.primary,
    fontSize: 11,
  },
  agendaPedidoItems: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
  agendaPedidoTotal: {
    ...typography.labelBold,
    color: colors.primary,
    fontSize: 12,
  },
  insumoCard: {
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.sm,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.surfaceVariant,
    gap: 4,
  },
  insumoCardAlert: {
    backgroundColor: "rgba(186,26,26,0.07)",
    borderColor: "rgba(186,26,26,0.3)",
  },
  insumoTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: spacing.xs,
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
  insumoStatus: {
    ...typography.labelBold,
    fontSize: 11,
  },
  insumoStatusErr: {
    color: colors.error,
  },
  insumoStatusOk: {
    color: colors.tertiary,
  },
  insumoMetrics: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  insumoMeta: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
  },
});
