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
import { useFocusEffect } from "@react-navigation/native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Card, Badge, PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useAuth } from "../../auth/AuthContext";
import { usePedidos } from "../../lib/hooks/usePedidos";
import { useAlertasInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import { hoyLocalISO } from "../../lib/utils/constants";
import { CalculadoraModal } from "../recipes/CalculadoraModal";

const formatFechaEspanol = () => {
  try {
    const formatted = new Intl.DateTimeFormat("es-VE", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date());
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return hoyLocalISO();
  }
};

export const DashboardScreen = ({ navigation }) => {
  const { user } = useAuth();
  const { data: rawPedidos, loading: loadingPedidos, refetch } = usePedidos();
  const {
    data: rawAlertas,
    loading: loadingAlertas,
    refetch: refetchAlertas,
  } = useAlertasInventario();
  const { format } = useCurrency();
  const [showCalculadora, setShowCalculadora] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchAlertas()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetch, refetchAlertas]);

  // Refresca al volver a la pantalla (pedidos y stock al día)
  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchAlertas();
    }, [refetch, refetchAlertas]),
  );

  const pedidos = Array.isArray(rawPedidos) ? rawPedidos : (rawPedidos?.pedidos || []);
  const proxVencerList = Array.isArray(rawAlertas?.proximosAVencer) ? rawAlertas.proximosAVencer : [];
  const stockBajoList = Array.isArray(rawAlertas?.stockBajo) ? rawAlertas.stockBajo : [];
  const topVenc = proxVencerList.slice(0, 2);
  const topStock = stockBajoList.slice(0, 2);
  const fechaHoyLabel = formatFechaEspanol();

  const pedidosEnCocina = pedidos.filter(
    (p) => p.estado_entrega === "En Cocina",
  );

  const hoyLocal = hoyLocalISO();
  // Paridad con la web: "Entrega Hoy" = pedidos activos con fecha_entrega igual a hoy.
  const entregaHoy = pedidos.filter(
    (p) => p.estado_entrega !== "Cancelado" && (p.fecha_entrega || "").slice(0, 10) === hoyLocal,
  ).length;

  const stockBajo = stockBajoList.length || 0;
  // "Pedidos Pendientes" = órdenes activas (excluye Entregado y Cancelado, en paridad con Web).
  const pedidosPendientes = pedidos.filter(
    (p) => p.estado_entrega !== "Entregado" && p.estado_entrega !== "Cancelado",
  ).length;
  const porCobrar = pedidos
    .filter((p) => p.estado_pago !== "Pagado" && p.estado_entrega !== "Cancelado")
    .reduce(
      (sum, p) =>
        sum + (parseFloat(p.costo_total || 0) - parseFloat(p.monto_abonado || 0)),
      0,
    );

  const METRICS = [
    {
      label: "Pedidos Pendientes",
      value: String(pedidosPendientes),
      bg: colors.metricBg1,
      border: colors.metricBorder1,
      textColor: colors.metricText1,
      iconName: "receipt-long",
      onPress: () => navigation.navigate("Pedidos"),
    },
    {
      label: "Stock Bajo",
      value: String(stockBajo),
      bg: colors.metricBg2,
      border: colors.metricBorder2,
      textColor: colors.metricText2,
      iconName: "warning-amber",
      onPress: () => navigation.navigate("Inventario"),
    },
    {
      label: "Por Cobrar",
      value: format(porCobrar),
      bg: colors.metricBg3,
      border: colors.metricBorder3,
      textColor: colors.metricText3,
      iconName: "payments",
      onPress: () => navigation.navigate("Pedidos"),
    },
    {
      label: "Entrega Hoy",
      value: String(entregaHoy),
      bg: colors.metricBg4,
      border: colors.metricBorder4,
      textColor: colors.metricText4,
      iconName: "event-available",
      onPress: () => navigation.navigate("Pedidos"),
    },
  ];

  return (
    <ScreenWrapper edges={[]}>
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
        {/* Saludo y Encabezado de la cocina */}
        <FadeInView style={styles.greeting}>
          <View>
            <Text style={styles.greetingText}>
              ¡Hola, {user?.nombre || "Chef Capibara"}!
            </Text>
            <Text style={styles.greetingDate}>{fechaHoyLabel}</Text>
            <Text style={styles.greetingSub}>Resumen y operaciones del día</Text>
          </View>
        </FadeInView>

        {/* Matriz de Métricas principales */}
        <FadeInView delay={50} style={styles.metricsGrid}>
          {METRICS.map((m, i) => (
            <PressableScale
              key={i}
              style={[
                styles.metricCard,
                { backgroundColor: m.bg, borderColor: m.border },
              ]}
              onPress={m.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${m.label}: ${m.value}`}
            >
              <View style={styles.metricHeader}>
                <MaterialIcons name={m.iconName} size={22} color={m.textColor} />
              </View>
              <Text style={[styles.metricValue, { color: m.textColor }]} numberOfLines={2} adjustsFontSizeToFit>
                {m.value}
              </Text>
              <Text style={[styles.metricLabel, { color: m.textColor }]}>
                {m.label}
              </Text>
            </PressableScale>
          ))}
        </FadeInView>

        {/* Accesos Rápidos Operativos */}
        <FadeInView delay={90} style={styles.quickActionsGrid}>
          <PressableScale
            style={[styles.quickActionBtn, styles.quickActionPrimary]}
            onPress={() => navigation.navigate("NuevoPedido")}
            accessibilityRole="button"
            accessibilityLabel="Nuevo Pedido"
          >
            <MaterialIcons name="add-shopping-cart" size={20} color={colors.onPrimaryContainer} />
            <Text style={styles.quickActionPrimaryText}>Nuevo Pedido</Text>
          </PressableScale>

          <PressableScale
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate("Recipes")}
            accessibilityRole="button"
            accessibilityLabel="Productos y Recetas"
          >
            <MaterialIcons name="cake" size={20} color={colors.primary} />
            <Text style={styles.quickActionText}>Productos</Text>
          </PressableScale>

          <PressableScale
            style={styles.quickActionBtn}
            onPress={() => setShowCalculadora(true)}
            accessibilityRole="button"
            accessibilityLabel="Calculadora de precios"
          >
            <MaterialIcons name="calculate" size={20} color={colors.primary} />
            <Text style={styles.quickActionText}>Calculadora</Text>
          </PressableScale>

          <PressableScale
            style={styles.quickActionBtn}
            onPress={() => navigation.navigate("Reportes")}
            accessibilityRole="button"
            accessibilityLabel="Reportes y auditoría"
          >
            <MaterialIcons name="insert-chart" size={20} color={colors.primary} />
            <Text style={styles.quickActionText}>Reportes</Text>
          </PressableScale>
        </FadeInView>

        {/* Sección de Producción Activa (En Cocina) */}
        <FadeInView delay={120} style={styles.section}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <MaterialIcons name="soup-kitchen" size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>Producción Activa</Text>
            </View>
            <Badge
              label={`${pedidosEnCocina.length} en cocina`}
              variant="warning"
            />
          </View>

          {loadingPedidos && (
            <View style={styles.skeletonList}>
              <SkeletonBox height={76} radius={borderRadius.lg} />
              <SkeletonBox height={76} radius={borderRadius.lg} />
            </View>
          )}

          {!loadingPedidos && pedidosEnCocina.length === 0 && (
            <View style={styles.emptyCard}>
              <MaterialIcons name="check-circle-outline" size={36} color={colors.tertiary} />
              <Text style={styles.emptyCardTitle}>Sin pedidos en cocina</Text>
              <Text style={styles.emptyCardDesc}>
                Pasa un pedido a "En Cocina" desde Pedidos para iniciar la producción y descontar ingredientes por FIFO.
              </Text>
            </View>
          )}

          {!loadingPedidos &&
            pedidosEnCocina.map((order) => (
              <Card key={order.id_pedido} style={styles.orderCard}>
                <View style={styles.orderLeft}>
                  <View style={styles.orderIdRow}>
                    <Text style={styles.orderId}>Pedido #{order.id_pedido}</Text>
                    <View style={styles.orderDot} />
                    <Text style={styles.orderDue}>
                      Entrega: {order.fecha_entrega ? String(order.fecha_entrega).slice(0, 10) : "Hoy"}
                    </Text>
                  </View>
                  <Text style={styles.orderName} numberOfLines={1}>
                    {order.observaciones || `Pedido #${order.id_pedido}`}
                  </Text>
                  <Text style={styles.orderClient}>
                    Cliente: {order.Cliente?.nombre || "General"} {order.Cliente?.apellido || ""}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.orderAction}
                  onPress={() =>
                    navigation.navigate("DetallePedido", {
                      pedidoId: order.id_pedido,
                    })
                  }
                  activeOpacity={0.7}
                >
                  <Text style={styles.orderActionText}>Ver</Text>
                  <MaterialIcons name="chevron-right" size={20} color={colors.primary} />
                </TouchableOpacity>
              </Card>
            ))}
        </FadeInView>

        {/* Sección compacta: Alertas FEFO y Stock */}
        <FadeInView delay={140} style={[styles.section, styles.alertsSection]}>
          <View style={styles.sectionHeader}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <MaterialIcons name="notifications-active" size={20} color={colors.primary} />
              <Text style={styles.sectionTitle}>Alertas FEFO y Stock</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate("Notificaciones")}
              style={styles.seeAllBtn}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Ver todas las alertas"
            >
              <Text style={styles.seeAllText}>Ver todo</Text>
              <MaterialIcons name="chevron-right" size={18} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {loadingAlertas && !refreshing && (
            <View style={styles.skeletonList}>
              <SkeletonBox height={64} radius={borderRadius.lg} />
            </View>
          )}

          {!loadingAlertas && topVenc.length === 0 && topStock.length === 0 && (
            <View style={styles.healthyCard}>
              <MaterialIcons name="verified" size={24} color={colors.tertiary} />
              <View style={{ flex: 1 }}>
                <Text style={styles.healthyTitle}>Todo al día</Text>
                <Text style={styles.healthyDesc}>
                  Inventario saludable: sin lotes próximos a vencer ni insumos en mínimo.
                </Text>
              </View>
            </View>
          )}

          {!loadingAlertas &&
            topVenc.map((a, idx) => {
              const ingId = a.ingrediente?.id_ingrediente || a.id_ingrediente || null;
              const nombre =
                a.ingrediente?.nombre_ing ||
                (typeof a.ingrediente === "string" ? a.ingrediente : "Ingrediente");
              const unidad = a.ingrediente?.unidad_medida || a.unidad || "";
              const dias = Number(a.diasRestantes ?? a.dias ?? 0);
              const isCrit = dias <= 3;
              const diasLabel = dias <= 0 ? "Vence hoy" : `En ${dias}d`;

              return (
                <PressableScale
                  key={`dash-venc-${a.id_lote || idx}`}
                  style={[styles.alertRow, isCrit ? styles.alertRowCrit : styles.alertRowWarn]}
                  onPress={() =>
                    ingId
                      ? navigation.navigate("DetalleProducto", { ingredienteId: ingId })
                      : navigation.navigate("Notificaciones")
                  }
                >
                  <MaterialIcons
                    name="schedule"
                    size={18}
                    color={isCrit ? colors.error : colors.pendiente}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.alertRowTitle} numberOfLines={1}>{nombre}</Text>
                    <Text style={styles.alertRowSub} numberOfLines={1}>
                      {a.id_lote ? `Lote #${a.id_lote} · ` : ""}{parseFloat(a.cantidad ?? a.cantidad_actual ?? 0)} {unidad}
                    </Text>
                  </View>
                  <Badge label={diasLabel} variant={isCrit ? "critical" : "warning"} />
                </PressableScale>
              );
            })}

          {!loadingAlertas &&
            topStock.map((item, idx) => {
              const ingId = item.id_ingrediente || null;
              const nombre = item.nombre_ing || item.nombre || "Ingrediente";
              const unidad = item.unidad_medida || item.unidad || "";
              const stockAct = parseFloat(item.stock_actual ?? item.stockActual ?? 0);
              const stockMin = parseFloat(item.stock_minimo ?? item.stockMinimo ?? 0);
              const isOut = stockAct <= 0;

              return (
                <PressableScale
                  key={`dash-stock-${ingId || idx}`}
                  style={[styles.alertRow, isOut ? styles.alertRowCrit : styles.alertRowWarn]}
                  onPress={() =>
                    ingId
                      ? navigation.navigate("DetalleProducto", { ingredienteId: ingId })
                      : navigation.navigate("Notificaciones")
                  }
                >
                  <MaterialIcons
                    name="inventory-2"
                    size={18}
                    color={isOut ? colors.error : colors.pendiente}
                  />
                  <View style={{ flex: 1 }}>
                    <Text style={styles.alertRowTitle} numberOfLines={1}>{nombre}</Text>
                    <Text style={styles.alertRowSub} numberOfLines={1}>
                      Stock {stockAct} / mín. {stockMin} {unidad}
                    </Text>
                  </View>
                  <Badge
                    label={isOut ? "Sin Stock" : "Stock bajo"}
                    variant={isOut ? "critical" : "warning"}
                  />
                </PressableScale>
              );
            })}
        </FadeInView>
      </ScrollView>

      {/* Modal de Calculadora de Precios */}
      <CalculadoraModal
        visible={showCalculadora}
        onClose={() => setShowCalculadora(false)}
      />
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 100 },
  greeting: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.md,
  },
  greetingText: { ...typography.headlineMd, color: colors.onBackground, fontSize: 22 },
  greetingDate: {
    ...typography.labelCaption,
    fontFamily: fonts.interSemiBold,
    color: colors.primary,
    marginTop: 2,
  },
  greetingSub: { ...typography.bodySm, color: colors.onSurfaceVariant, marginTop: 1 },
  avatarButton: { padding: 4 },
  metricsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.md,
  },
  metricCard: {
    width: "48%",
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    gap: 4,
    ...shadows.sm,
  },
  metricHeader: { flexDirection: "row", alignItems: "center" },
  metricValue: { ...typography.headlineMd, ...tabularNums, fontSize: 18 },
  metricLabel: { ...typography.labelCaption, fontFamily: fonts.interSemiBold, fontSize: 11 },
  quickActionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.sm,
    marginBottom: spacing.lg,
  },
  quickActionBtn: {
    width: "48%",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    minHeight: 48,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    paddingHorizontal: 10,
  },
  quickActionPrimary: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  quickActionPrimaryText: {
    ...typography.labelBold,
    color: colors.onPrimaryContainer,
    fontSize: 12,
  },
  quickActionText: {
    ...typography.labelBold,
    color: colors.primary,
    fontSize: 12,
  },
  section: { gap: spacing.sm, marginTop: spacing.xs },
  sectionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 4,
  },
  sectionTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 16 },
  skeletonList: { gap: spacing.sm },
  emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center", padding: spacing.lg },
  emptyCard: {
    padding: spacing.lg,
    alignItems: "center",
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 6,
  },
  emptyCardTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 14 },
  emptyCardDesc: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    textAlign: "center",
    fontSize: 12,
    lineHeight: 16,
  },
  orderCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    marginBottom: spacing.xs,
  },
  orderLeft: { flex: 1, gap: 2 },
  orderIdRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  orderId: { ...typography.labelBold, color: colors.primary, fontSize: 13 },
  orderDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: colors.outline },
  orderDue: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  orderName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface },
  orderClient: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  orderAction: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
    paddingLeft: spacing.sm,
  },
  orderActionText: { ...typography.labelBold, color: colors.primary, fontSize: 13 },
  alertsSection: { marginTop: spacing.md },
  seeAllBtn: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 36,
    paddingLeft: 8,
  },
  seeAllText: { ...typography.labelBold, color: colors.primary, fontSize: 12 },
  healthyCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.md,
    backgroundColor: colors.metricBg4,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.metricBorder4,
  },
  healthyTitle: { ...typography.labelBold, color: colors.tertiary, fontSize: 13 },
  healthyDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  alertRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
    padding: spacing.sm,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    borderLeftWidth: 4,
    ...shadows.sm,
  },
  alertRowCrit: { borderLeftColor: colors.error },
  alertRowWarn: { borderLeftColor: colors.pendiente },
  alertRowTitle: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
  alertRowSub: { ...typography.metadata, ...tabularNums, color: colors.onSurfaceVariant, fontSize: 11 },
});
