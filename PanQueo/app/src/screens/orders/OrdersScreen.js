import { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TextInput,
  TouchableOpacity,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Badge, Button, PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { usePedidos } from "../../lib/hooks/usePedidos";
import { useCurrency } from "../../lib/currency";

const FILTERS = ["Todos", "Pendientes", "En Cocina", "Listos"];

const FILTER_MAP = {
  Todos: null,
  Pendientes: "Por Preparar",
  "En Cocina": "En Cocina",
  Listos: "Listo",
};

const BADGE_VARIANT_MAP = {
  "Por Preparar": "pendiente",
  Pendiente: "pendiente",
  "En Cocina": "enCocina",
  Listo: "listo",
  Entregado: "entregado",
  Cancelado: "critical",
};

const PAY_BADGE_VARIANT_MAP = {
  Pagado: "success",
  Abonado: "enCocina",
  Pendiente: "warning",
};

export const OrdersScreen = ({ navigation }) => {
  const [activeFilter, setActiveFilter] = useState("Todos");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const { data: rawOrders, loading, refetch } = usePedidos();
  const { format } = useCurrency();
  const orders = Array.isArray(rawOrders) ? rawOrders : (rawOrders?.pedidos || []);
  // Solo pendientes: se excluyen los entregados y cancelados (paridad con Dashboard y Web).
  const ordersPendientes = orders.filter(
    (p) => p.estado_entrega !== "Entregado" && p.estado_entrega !== "Cancelado",
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  // Refresca al volver a la pantalla (nuevo pedido, cambio de estado, etc.)
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const query = search.trim().toLowerCase();
  const normalizedIdQuery = query.replace(/^#/, "");

  const filtered = ordersPendientes.filter((p) => {
    if (activeFilter !== "Todos" && p.estado_entrega !== FILTER_MAP[activeFilter]) {
      return false;
    }
    if (!query) return true;
    const orderId = String(p.id_pedido || "");
    const clientName = `${p.Cliente?.nombre || ""} ${p.Cliente?.apellido || ""}`.toLowerCase();
    return orderId.includes(normalizedIdQuery) || clientName.includes(query);
  });

  return (
    <ScreenWrapper edges={[]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <View>
            <Text style={styles.title}>Órdenes y Pedidos</Text>
            <Text style={styles.subtitle}>{ordersPendientes.length} pedidos pendientes</Text>
          </View>
          <Button
            title="+ Nuevo Pedido"
            variant="primary"
            onPress={() => navigation.navigate("NuevoPedido")}
          />
        </View>

        {/* Buscador por #pedido o cliente */}
        <View style={styles.searchRow}>
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar por #pedido o cliente..."
            placeholderTextColor={colors.outline}
            value={search}
            onChangeText={setSearch}
            returnKeyType="search"
            accessibilityLabel="Buscar pedidos por número o cliente"
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch("")}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
            >
              <MaterialIcons name="close" size={18} color={colors.outline} />
            </TouchableOpacity>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.filtersRow}
        >
          {FILTERS.map((f) => (
            <PressableScale
              key={f}
              style={[
                styles.filterPill,
                activeFilter === f && styles.filterPillActive,
              ]}
              onPress={() => setActiveFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: activeFilter === f }}
            >
              <Text
                style={[
                  styles.filterText,
                  activeFilter === f && styles.filterTextActive,
                ]}
              >
                {f}
              </Text>
            </PressableScale>
          ))}
        </ScrollView>

        {loading && !refreshing && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={138} radius={borderRadius.lg} />
            <SkeletonBox height={138} radius={borderRadius.lg} />
            <SkeletonBox height={138} radius={borderRadius.lg} />
          </View>
        )}

        {!loading &&
          filtered.map((order, idx) => {
            const badgeVariant = BADGE_VARIANT_MAP[order.estado_entrega] || "pendiente";
            const payState = order.estado_pago || "Pendiente";
            const payVariant = PAY_BADGE_VARIANT_MAP[payState] || "warning";
            return (
              <FadeInView key={order.id_pedido} delay={Math.min(120, idx * 30)}>
                <PressableScale
                  style={styles.orderCard}
                  onPress={() =>
                    navigation.navigate("DetallePedido", {
                      pedidoId: order.id_pedido,
                    })
                  }
                >
                  <View style={styles.orderTop}>
                    <View style={styles.orderTopLeft}>
                      <Text style={styles.orderId}>#{order.id_pedido}</Text>
                      <Badge
                        label={order.estado_entrega}
                        variant={badgeVariant}
                        dot
                      />
                      {order.es_delivery && (
                        <MaterialIcons name="delivery-dining" size={18} color={colors.primary} />
                      )}
                    </View>
                    <Text style={styles.orderTotal}>
                      {format(order.costo_total || 0)}
                    </Text>
                  </View>

                  <View style={styles.orderDetails}>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Cliente:</Text>
                      <Text style={styles.detailValue}>
                        {order.Cliente?.nombre || `ID ${order.id_cliente}`} {order.Cliente?.apellido || ""}
                      </Text>
                    </View>
                    <View style={styles.detailRow}>
                      <Text style={styles.detailLabel}>Entrega:</Text>
                      <Text style={styles.detailValue}>
                        {order.fecha_entrega ? String(order.fecha_entrega).slice(0, 10) : "—"}
                      </Text>
                    </View>
                    <View style={styles.detailRowPay}>
                      <Text style={styles.detailLabel}>Pago:</Text>
                      <Badge label={payState} variant={payVariant} />
                    </View>
                  </View>

                  <View style={styles.viewDetail}>
                    <Text style={styles.viewDetailText}>Ver Detalle Completo</Text>
                    <MaterialIcons name="arrow-forward" size={16} color={colors.primary} />
                  </View>
                </PressableScale>
              </FadeInView>
            );
          })}

        {!loading && filtered.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="receipt-long" size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin pedidos por aquí</Text>
            <Text style={styles.emptyText}>
              {search.trim()
                ? `No hay pedidos que coincidan con "${search.trim()}".`
                : `No hay pedidos pendientes ${activeFilter !== "Todos" ? `en "${activeFilter.toLowerCase()}"` : "registrados en este momento"}.`}
            </Text>
          </FadeInView>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
  subtitle: { ...typography.metadata, ...tabularNums, color: colors.onSurfaceVariant, marginTop: -2 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    height: 44,
    gap: 8,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  searchInput: {
    flex: 1,
    fontFamily: fonts.interRegular,
    fontSize: 14,
    color: colors.onSurface,
    paddingVertical: 0,
  },
  filtersRow: { marginBottom: spacing.xs },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    marginRight: spacing.xs,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  filterPillActive: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  filterText: {
    ...typography.labelCaption,
    fontFamily: fonts.interSemiBold,
    color: colors.onSurfaceVariant,
  },
  filterTextActive: {
    fontFamily: fonts.interBold,
    color: colors.onPrimaryContainer,
  },
  skeletonList: { gap: spacing.sm },
  orderCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    ...shadows.sm,
    gap: spacing.xs,
  },
  orderTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  orderTopLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  orderId: { ...typography.titleSm, ...tabularNums, fontSize: 16, color: colors.onSurface },
  orderTotal: { ...typography.labelBold, ...tabularNums, color: colors.primary, fontSize: 14 },
  orderDetails: {
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    padding: 10,
    gap: 6,
    marginVertical: 4,
  },
  detailRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  detailRowPay: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 2,
  },
  detailLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  detailValue: { ...typography.bodySm, ...tabularNums, fontFamily: fonts.interMedium, color: colors.onSurface, fontSize: 12 },
  viewDetail: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 4,
    paddingTop: 4,
  },
  viewDetailText: { ...typography.buttonText, color: colors.primary, fontSize: 12 },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    marginTop: spacing.md,
    gap: 6,
  },
  emptyTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 15 },
  emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
});
