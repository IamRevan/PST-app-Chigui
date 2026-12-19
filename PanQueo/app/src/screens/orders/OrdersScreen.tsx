import { useState, useCallback, useMemo, useRef } from "react";
import {
  ActivityIndicator,
  FlatList,
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TextInput,
  TouchableOpacity,
} from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useReducedMotion } from "react-native-reanimated";
import {
  getSiguienteEstadoEntrega,
  puedeTransicionarEstadoEntrega,
} from "@panqueo/shared";
import {
  Plus,
  Search,
  X,
  Truck,
  User,
  Calendar,
  ArrowRight,
  ReceiptText,
  ChevronRight,
} from "lucide-react-native";
import { useFocusEffect } from "@react-navigation/native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import {
  Badge,
  Icon,
  PressableScale,
  FadeInView,
  SkeletonBox,
  useToast,
} from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useAuth } from "../../auth/AuthContext";
import {
  useInfinitePedidos,
  useCambiarEstadoPedidoMutation,
} from "../../lib/hooks/usePedidos";
import { useCurrency } from "../../lib/currency";
import { hoyLocalISO } from "../../lib/utils/constants";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type BadgeVariant =
  | "success"
  | "warning"
  | "critical"
  | "info"
  | "default"
  | "pendiente"
  | "enCocina"
  | "listo"
  | "entregado";

interface ScreenProps {
  navigation: any;
  route?: any;
}

interface OrderCliente {
  nombre?: string;
  apellido?: string;
}

interface OrderItem {
  id_pedido: number;
  id_cliente?: number;
  estado_entrega: string;
  estado_pago?: string | null;
  fecha_entrega?: string | null;
  costo_total?: number | string | null;
  es_delivery?: boolean;
  Cliente?: OrderCliente | null;
}

const FILTERS = ["Todos", "Por Preparar", "En Cocina", "Listo"] as const;
type OrderFilter = (typeof FILTERS)[number];

const DATE_RANGES = [
  { key: "todos", label: "Todos" },
  { key: "hoy", label: "Hoy" },
  { key: "7d", label: "7 días" },
  { key: "30d", label: "30 días" },
] as const;
type DateRangeKey = (typeof DATE_RANGES)[number]["key"];

const BADGE_VARIANT_MAP: Record<string, BadgeVariant> = {
  "Por Preparar": "pendiente",
  Pendiente: "pendiente",
  "En Cocina": "enCocina",
  Listo: "listo",
  Entregado: "entregado",
  Cancelado: "critical",
};

const PAY_BADGE_VARIANT_MAP: Record<string, BadgeVariant> = {
  Pagado: "success",
  Abonado: "enCocina",
  Pendiente: "warning",
};

export const OrdersScreen = ({ navigation }: ScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { user } = useAuth();
  const { showToast } = useToast();
  const reduceMotion = useReducedMotion();
  const swipeRefs = useRef<Record<number, SwipeableMethods | null>>({});

  const [activeFilter, setActiveFilter] = useState<OrderFilter>("Todos");
  const [dateRange, setDateRange] = useState<DateRangeKey>("todos");
  const [search, setSearch] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const dateFilterParams = useMemo(() => {
    const hoy = hoyLocalISO(0);
    if (dateRange === "hoy") return { fecha_desde: hoy, fecha_hasta: hoy };
    if (dateRange === "7d") return { fecha_desde: hoyLocalISO(-7) };
    if (dateRange === "30d") return { fecha_desde: hoyLocalISO(-30) };
    return {};
  }, [dateRange]);

  const {
    pedidos: rawOrders,
    loading,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
    refetch,
  } = useInfinitePedidos({
    ...dateFilterParams,
    estado_entrega: activeFilter !== "Todos" ? activeFilter : undefined,
    limit: 20,
  });
  const cambiarEstado = useCambiarEstadoPedidoMutation();
  const { format } = useCurrency();

  const handleAdvanceOrder = useCallback(
    async (order: OrderItem, nextState: string) => {
      swipeRefs.current[order.id_pedido]?.close();
      try {
        const result = await cambiarEstado.mutateAsync({
          pedidoId: order.id_pedido,
          payload: { estado_entrega: nextState },
        });
        if (result?.queuedOffline) {
          showToast(
            `Sin conexión: pedido #${order.id_pedido} → ${nextState} en cola offline.`,
            "info",
          );
        } else {
          showToast(`Pedido #${order.id_pedido} → ${nextState}`, "success");
        }
      } catch (err: any) {
        showToast(
          err?.message || "No se pudo actualizar el estado del pedido.",
          "error",
        );
      }
    },
    [cambiarEstado, showToast],
  );

  const orders: OrderItem[] = Array.isArray(rawOrders) ? rawOrders : [];
  const ordersPendientes = useMemo(
    () =>
      orders.filter(
        (p) => p.estado_entrega !== "Entregado" && p.estado_entrega !== "Cancelado",
      ),
    [orders],
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const handleLoadMore = useCallback(() => {
    if (hasNextPage && !isFetchingNextPage) {
      fetchNextPage();
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const query = search.trim().toLowerCase();
  const normalizedIdQuery = query.replace(/^#/, "");

  const filtered = useMemo(
    () =>
      ordersPendientes.filter((p) => {
        if (activeFilter !== "Todos" && p.estado_entrega !== activeFilter) {
          return false;
        }
        if (!query) return true;
        const orderId = String(p.id_pedido || "");
        const clientName = `${p.Cliente?.nombre || ""} ${p.Cliente?.apellido || ""}`.toLowerCase();
        const fecha = String(p.fecha_entrega || "").toLowerCase();
        return (
          orderId.includes(normalizedIdQuery) ||
          clientName.includes(query) ||
          fecha.includes(query)
        );
      }),
    [ordersPendientes, activeFilter, query, normalizedIdQuery],
  );

  const renderOrderItem = useCallback(
    ({ item: order, index: idx }: { item: OrderItem; index: number }) => {
      const badgeVariant = BADGE_VARIANT_MAP[order.estado_entrega] || "pendiente";
      const payState = order.estado_pago || "Pendiente";
      const payVariant = PAY_BADGE_VARIANT_MAP[payState] || "warning";
      const clientName = order.Cliente
        ? `${order.Cliente.nombre || ""} ${order.Cliente.apellido || ""}`.trim()
        : `Cliente #${order.id_cliente || "General"}`;
      const fechaEntrega = order.fecha_entrega
        ? String(order.fecha_entrega).slice(0, 10)
        : "Por definir";
      const nextState = getSiguienteEstadoEntrega(order.estado_entrega);
      const canAdvance = Boolean(
        nextState &&
          puedeTransicionarEstadoEntrega(
            user?.rol,
            order.estado_entrega,
            nextState,
          ),
      );

      const cardContent = (
        <PressableScale
          style={styles.orderCard}
          onPress={() =>
            navigation.navigate("DetallePedido", {
              pedidoId: order.id_pedido,
            })
          }
          accessibilityRole="button"
          accessibilityLabel={`Ver detalle del pedido ${order.id_pedido}`}
        >
          <View style={styles.orderTop}>
            <View style={styles.orderTopLeft}>
              <Text style={styles.orderId}>#{order.id_pedido}</Text>
              <Badge label={order.estado_entrega} variant={badgeVariant} dot />
              {order.es_delivery ? (
                <View style={styles.deliveryIconWrap}>
                  <Icon icon={Truck} size={16} color={colors.primary} />
                </View>
              ) : null}
            </View>
            <Text style={styles.orderTotal}>
              {format(order.costo_total || 0)}
            </Text>
          </View>

          <View style={styles.orderDetails}>
            <View style={styles.detailRow}>
              <View style={styles.detailIconLabel}>
                <Icon icon={User} size={15} color={colors.primary} />
                <Text style={styles.detailClient} numberOfLines={1}>
                  {clientName}
                </Text>
              </View>
            </View>
            <View style={styles.detailRowBetween}>
              <View style={styles.detailIconLabel}>
                <Icon
                  icon={Calendar}
                  size={14}
                  color={colors.onSurfaceVariant}
                />
                <Text style={styles.detailDate}>{fechaEntrega}</Text>
              </View>
              <Badge label={payState} variant={payVariant} />
            </View>
          </View>

          <View style={styles.cardFooterRow}>
            <View style={styles.viewDetailBar}>
              <Text style={styles.viewDetailText}>Ver Detalle y Pagos</Text>
              <Icon icon={ArrowRight} size={16} color={colors.primary} />
            </View>
            {canAdvance && nextState ? (
              <TouchableOpacity
                style={styles.advanceBtn}
                onPress={() => handleAdvanceOrder(order, nextState)}
                accessibilityRole="button"
                accessibilityLabel={`Avanzar pedido ${order.id_pedido} a ${nextState}`}
              >
                <Text style={styles.advanceBtnText} numberOfLines={1}>
                  {nextState}
                </Text>
                <Icon
                  icon={ChevronRight}
                  size={15}
                  color={colors.onPrimaryContainer}
                />
              </TouchableOpacity>
            ) : null}
          </View>
        </PressableScale>
      );

      return (
        <FadeInView delay={Math.min(120, idx * 25)}>
          {canAdvance && nextState ? (
            <ReanimatedSwipeable
              ref={(ref) => {
                swipeRefs.current[order.id_pedido] = ref;
              }}
              friction={reduceMotion ? 1 : 2}
              overshootRight={false}
              rightThreshold={60}
              renderRightActions={() => (
                <TouchableOpacity
                  style={styles.swipeAdvanceAction}
                  onPress={() => handleAdvanceOrder(order, nextState)}
                  accessibilityRole="button"
                  accessibilityLabel={`Avanzar a ${nextState}`}
                >
                  <Icon
                    icon={ChevronRight}
                    size={20}
                    color={colors.onPrimaryContainer}
                  />
                  <Text style={styles.swipeActionText}>{nextState}</Text>
                </TouchableOpacity>
              )}
            >
              {cardContent}
            </ReanimatedSwipeable>
          ) : (
            cardContent
          )}
        </FadeInView>
      );
    },
    [colors, format, handleAdvanceOrder, navigation, reduceMotion, styles, user?.rol],
  );

  const listHeader = (
    <View style={styles.headerBlock}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Órdenes y Pedidos</Text>
          <Text style={styles.subtitle}>
            {ordersPendientes.length}{" "}
            {ordersPendientes.length === 1 ? "pedido activo" : "pedidos activos"}
          </Text>
        </View>
        <PressableScale
          style={styles.newOrderBtn}
          onPress={() => navigation.navigate("NuevoPedido")}
          accessibilityRole="button"
          accessibilityLabel="Nuevo Pedido"
        >
          <Icon icon={Plus} size={18} color={colors.onPrimaryContainer} />
          <Text style={styles.newOrderBtnText}>Nuevo Pedido</Text>
        </PressableScale>
      </View>

      {/* Buscador por #pedido, cliente o fecha */}
      <View style={styles.searchRow}>
        <Icon icon={Search} size={20} color={colors.onSurfaceVariant} />
        <TextInput
          style={styles.searchInput}
          placeholder="Buscar pedido #ID, cliente o fecha..."
          placeholderTextColor={colors.outline}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
          accessibilityLabel="Buscar pedidos por número, cliente o fecha"
        />
        {search ? (
          <TouchableOpacity
            onPress={() => setSearch("")}
            style={styles.clearSearchBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda"
          >
            <Icon icon={X} size={18} color={colors.onSurfaceVariant} />
          </TouchableOpacity>
        ) : null}
      </View>

      {/* Selector de rango de fechas */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filtersRow}
      >
        {DATE_RANGES.map((r) => {
          const active = dateRange === r.key;
          return (
            <PressableScale
              key={r.key}
              style={[styles.datePill, active && styles.datePillActive]}
              onPress={() => setDateRange(r.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Icon
                icon={Calendar}
                size={13}
                color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
              />
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {r.label}
              </Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      {/* Filtro por estado de entrega */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filtersRow}
      >
        {FILTERS.map((f) => {
          const active = activeFilter === f;
          return (
            <PressableScale
              key={f}
              style={[styles.filterPill, active && styles.filterPillActive]}
              onPress={() => setActiveFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: active }}
            >
              <Text style={[styles.filterText, active && styles.filterTextActive]}>
                {f}
              </Text>
            </PressableScale>
          );
        })}
      </ScrollView>

      {loading && !refreshing && (
        <View style={styles.skeletonList}>
          <SkeletonBox height={148} radius={borderRadius.xl} />
          <SkeletonBox height={148} radius={borderRadius.xl} />
          <SkeletonBox height={148} radius={borderRadius.xl} />
        </View>
      )}
    </View>
  );

  const listEmpty = !loading ? (
    <FadeInView style={styles.emptyCard}>
      <Icon icon={ReceiptText} size={40} color={colors.outline} />
      <Text style={styles.emptyTitle}>Sin pedidos pendientes</Text>
      <Text style={styles.emptyText}>
        {search.trim()
          ? `No hay pedidos que coincidan con "${search.trim()}".`
          : `No hay órdenes ${activeFilter !== "Todos" ? `en "${activeFilter}"` : "activas en este momento"}.`}
      </Text>
      <PressableScale
        style={styles.emptyCta}
        onPress={() => navigation.navigate("NuevoPedido")}
      >
        <Icon icon={Plus} size={18} color={colors.onPrimaryContainer} />
        <Text style={styles.emptyCtaText}>Nuevo Pedido</Text>
      </PressableScale>
    </FadeInView>
  ) : null;

  const listFooter = hasNextPage ? (
    <TouchableOpacity
      style={[styles.loadMoreBtn, isFetchingNextPage && { opacity: 0.65 }]}
      onPress={handleLoadMore}
      disabled={isFetchingNextPage}
      activeOpacity={0.75}
      accessibilityRole="button"
      accessibilityLabel="Cargar más pedidos"
    >
      {isFetchingNextPage ? (
        <ActivityIndicator size="small" color={colors.primary} />
      ) : null}
      <Text style={styles.loadMoreText}>
        {isFetchingNextPage ? "Cargando más..." : "Cargar más"}
      </Text>
    </TouchableOpacity>
  ) : null;

  return (
    <ScreenWrapper edges={[]}>
      <FlatList
        data={loading ? [] : filtered}
        keyExtractor={(item) => String(item.id_pedido)}
        renderItem={renderOrderItem}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={listEmpty}
        ListFooterComponent={listFooter}
        onEndReached={handleLoadMore}
        onEndReachedThreshold={0.4}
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
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 104, gap: spacing.sm },
    headerBlock: { gap: spacing.sm },
    datePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: "center",
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    datePillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    loadMoreBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      marginTop: spacing.xs,
    },
    loadMoreText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
    },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.sm,
      marginBottom: 2,
    },
    title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
    subtitle: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      marginTop: 1,
    },
    newOrderBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    newOrderBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      gap: 8,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    searchInput: {
      flex: 1,
      fontFamily: fonts.interRegular,
      fontSize: 14,
      color: colors.onSurface,
      paddingVertical: 0,
    },
    clearSearchBtn: {
      width: 32,
      height: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    filtersRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 4,
    },
    filterPill: {
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: "center",
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLowest,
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
      fontSize: 12.5,
    },
    filterTextActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    skeletonList: { gap: spacing.sm },
    orderCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 10,
      ...(isDark ? {} : shadows.sm),
    },
    orderTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 8,
    },
    orderTopLeft: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 8,
      flex: 1,
    },
    orderId: {
      ...typography.titleSm,
      ...tabularNums,
      fontSize: 16,
      color: colors.primary,
    },
    deliveryIconWrap: {
      width: 26,
      height: 26,
      borderRadius: 8,
      backgroundColor: colors.pillBg,
      alignItems: "center",
      justifyContent: "center",
    },
    orderTotal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 14,
      textAlign: "right",
    },
    orderDetails: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 10,
      gap: 8,
    },
    detailRow: {
      flexDirection: "row",
      alignItems: "center",
    },
    detailRowBetween: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    detailIconLabel: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      flex: 1,
    },
    detailClient: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      fontSize: 13.5,
      flex: 1,
    },
    detailDate: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    cardFooterRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    viewDetailBar: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 10,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    viewDetailText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
    },
    advanceBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    advanceBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 12.5,
    },
    swipeAdvanceAction: {
      width: 112,
      marginLeft: 8,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.primaryContainer,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 8,
    },
    swipeActionText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
      fontSize: 11.5,
      textAlign: "center",
    },
    emptyCard: {
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      marginTop: spacing.sm,
      gap: 8,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 16 },
    emptyText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: "center",
    },
    emptyCta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
      marginTop: 4,
    },
    emptyCtaText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
  });
