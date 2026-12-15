import { useState, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Badge, PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { RegistrarLoteModal } from "./RegistrarLoteModal";
import { NuevoIngredienteModal } from "./NuevoIngredienteModal";
import {
  useInventario,
  useAlertasStockBajo,
} from "../../lib/hooks/useInventario";

const INVENTORY_FILTERS = ["Todos", "Stock Bajo", "Sin Stock"];

export const InventoryScreen = ({ navigation }) => {
  const [search, setSearch] = useState("");
  const [activeFilter, setActiveFilter] = useState("Todos");
  const [showLoteModal, setShowLoteModal] = useState(false);
  const [selectedIngrediente, setSelectedIngrediente] = useState("");
  const [showIngModal, setShowIngModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const { data: rawIngredientes, loading, refetch } = useInventario();
  const ingredientes = Array.isArray(rawIngredientes) ? rawIngredientes : (rawIngredientes?.ingredientes || []);
  const { data: stockBajo, refetch: refetchStock } = useAlertasStockBajo();

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchStock()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetch, refetchStock]);

  // Refresca al volver a la pantalla (stock actualizado al día)
  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchStock();
    }, [refetch, refetchStock]),
  );

  const stockBajoCount = stockBajo?.length || 0;
  const criticalItem = stockBajo && stockBajo.length > 0 ? stockBajo[0] : null;
  const criticalNombre = criticalItem?.nombre_ing || criticalItem?.nombre || "Ingrediente";
  const criticalMinimo = criticalItem?.stock_minimo ?? criticalItem?.stockMinimo ?? 0;
  const criticalUnidad = criticalItem?.unidad_medida || criticalItem?.unidad || "";

  const filtered = ingredientes.filter((i) => {
    const matchesSearch = (i.nombre_ing || i.nombre || "")
      .toLowerCase()
      .includes(search.toLowerCase());
    if (!matchesSearch) return false;
    const stockActual = parseFloat(i.stock_actual ?? i.stockActual ?? 0);
    const stockMinimo = parseFloat(i.stock_minimo ?? i.stockMinimo ?? 0);
    if (activeFilter === "Sin Stock") return stockActual <= 0;
    if (activeFilter === "Stock Bajo") return stockActual <= stockMinimo;
    return true;
  });

  const getStockStatus = (ing) => {
    const stockActual = parseFloat(ing.stock_actual ?? ing.stockActual ?? 0);
    const stockMinimo = parseFloat(ing.stock_minimo ?? ing.stockMinimo ?? 0);
    if (stockActual <= 0) {
      return { label: "Sin Stock", variant: "critical", color: colors.error, state: "out" };
    }
    if (stockActual <= stockMinimo) {
      return { label: "Stock Bajo", variant: "warning", color: colors.pendiente, state: "low" };
    }
    return { label: "Óptimo", variant: "success", color: colors.tertiary, state: "ok" };
  };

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
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Inventario de Materias Primas</Text>
            <Text style={styles.subtitle}>Stock disponible y control de lotes</Text>
          </View>
          <PressableScale
            style={styles.nuevoIngBtn}
            onPress={() => setShowIngModal(true)}
            accessibilityRole="button"
            accessibilityLabel="Agregar nuevo ingrediente"
          >
            <MaterialIcons name="add" size={18} color={colors.onPrimaryContainer} />
            <Text style={styles.nuevoIngText}>Ingrediente</Text>
          </PressableScale>
        </View>

        {/* Buscador de insumos */}
        <View style={styles.inputRow}>
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar ingredientes..."
            placeholderTextColor={colors.outline}
            value={search}
            onChangeText={setSearch}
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

        {/* Alerta de Stock Crítico */}
        {criticalItem && (
          <View style={styles.alertBanner}>
            <View style={styles.alertIcon}>
              <MaterialIcons name="warning-amber" size={22} color={colors.error} />
            </View>
            <View style={styles.alertText}>
              <Text style={styles.alertTitle}>Stock Crítico</Text>
              <Text style={styles.alertDesc}>
                {criticalNombre}: stock por debajo del mínimo ({criticalMinimo} {criticalUnidad})
              </Text>
            </View>
            <TouchableOpacity
              style={styles.alertBtn}
              onPress={() => {
                setSelectedIngrediente(criticalItem?.id_ingrediente);
                setShowLoteModal(true);
              }}
              activeOpacity={0.7}
            >
              <Text style={styles.alertBtnText}>Reponer</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Resumen de Insumos y Alertas */}
        <View style={styles.summaryGrid}>
          <View style={styles.summaryCard}>
            <MaterialIcons name="kitchen" size={20} color={colors.primary} />
            <Text style={styles.summaryLabel}>Total Insumos</Text>
            <Text style={[styles.summaryValue, { color: colors.primary }]}>
              {ingredientes?.length || 0}
            </Text>
          </View>
          <View style={styles.summaryCard}>
            <MaterialIcons name="notification-important" size={20} color={colors.error} />
            <Text style={styles.summaryLabel}>Alertas de Stock</Text>
            <Text style={[styles.summaryValue, { color: colors.error }]}>
              {stockBajoCount}
            </Text>
          </View>
        </View>

        {/* Enlaces a Módulos Complementarios */}
        <View style={styles.linksRow}>
          <PressableScale
            style={styles.moduleLink}
            onPress={() => navigation.navigate("Recipes")}
            accessibilityRole="button"
            accessibilityLabel="Productos y Recetas"
          >
            <View style={styles.linkLeft}>
              <MaterialIcons name="cake" size={20} color={colors.primary} />
              <Text style={styles.linkLabel}>Productos y Recetas</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
          </PressableScale>

          <PressableScale
            style={styles.moduleLink}
            onPress={() => navigation.navigate("AlertasVencimiento")}
            accessibilityRole="button"
            accessibilityLabel="Alertas de Vencimiento"
          >
            <View style={styles.linkLeft}>
              <MaterialIcons name="alarm" size={20} color={colors.primary} />
              <Text style={styles.linkLabel}>Alertas de Vencimiento</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
          </PressableScale>

          <PressableScale
            style={styles.moduleLink}
            onPress={() => navigation.navigate("ListaCompras")}
            accessibilityRole="button"
            accessibilityLabel="Lista de Compras"
          >
            <View style={styles.linkLeft}>
              <MaterialIcons name="shopping-cart" size={20} color={colors.primary} />
              <Text style={styles.linkLabel}>Lista de Compras</Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
          </PressableScale>
        </View>

        <View style={styles.listHeader}>
          <Text style={styles.listTitle}>Catálogo de Insumos</Text>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filtersRow}
        >
          {INVENTORY_FILTERS.map((f) => {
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

        {loading && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={140} radius={borderRadius.lg} />
            <SkeletonBox height={140} radius={borderRadius.lg} />
            <SkeletonBox height={140} radius={borderRadius.lg} />
          </View>
        )}

        {!loading && filtered.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="inventory-2" size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin ingredientes encontrados</Text>
            <Text style={styles.emptyText}>
              {search
                ? "Prueba con otro término de búsqueda."
                : activeFilter !== "Todos"
                  ? `No hay insumos en "${activeFilter}".`
                  : "Agrega tu primer insumo para controlar el stock."}
            </Text>
            {activeFilter !== "Todos" && !search && (
              <PressableScale
                style={styles.emptyResetBtn}
                onPress={() => setActiveFilter("Todos")}
                accessibilityRole="button"
                accessibilityLabel="Mostrar todos los insumos"
              >
                <Text style={styles.emptyResetText}>Ver todos</Text>
              </PressableScale>
            )}
          </FadeInView>
        )}

        {!loading &&
          filtered.map((ing, idx) => {
            const status = getStockStatus(ing);
            const stockActual = parseFloat(ing.stock_actual ?? ing.stockActual ?? 0);
            const stockMinimo = parseFloat(ing.stock_minimo ?? ing.stockMinimo ?? 0);
            const porcentaje =
              stockActual <= 0
                ? 0
                : stockMinimo > 0
                  ? Math.min(100, Math.round((stockActual / (stockMinimo * 2)) * 100))
                  : 100;

            return (
              <FadeInView key={ing.id_ingrediente} delay={Math.min(120, idx * 25)}>
                <PressableScale
                  style={[
                    styles.itemCard,
                    status.state === "out" && styles.itemCardCritical,
                    status.state === "low" && styles.itemCardWarning,
                  ]}
                  onPress={() =>
                    navigation.navigate("DetalleProducto", {
                      ingredienteId: ing.id_ingrediente,
                    })
                  }
                >
                  <View style={styles.itemTop}>
                    <View style={styles.itemInfo}>
                      <View style={styles.itemIcon}>
                        <MaterialIcons name="inventory-2" size={22} color={colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName}>{ing.nombre_ing || ing.nombre || "Ingrediente"}</Text>
                        <Text style={styles.itemUnit}>
                          Unidad: {ing.unidad_medida || ing.unidad || "—"} · Mínimo: {stockMinimo}
                        </Text>
                      </View>
                    </View>
                    <Badge label={status.label} variant={status.variant} />
                  </View>

                  <View style={styles.stockRow}>
                    <Text style={styles.stockLabel}>Stock actual disponible</Text>
                    <Text
                      style={[
                        styles.stockValue,
                        {
                          color:
                            status.state === "out"
                              ? colors.error
                              : status.state === "low"
                                ? colors.pendiente
                                : colors.tertiary,
                        },
                      ]}
                    >
                      {stockActual} {ing.unidad_medida || ing.unidad || ""}
                    </Text>
                  </View>

                  <View style={styles.barBg}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          backgroundColor: status.color,
                          width: `${porcentaje}%`,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.itemActions}>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() => {
                        setSelectedIngrediente(ing.id_ingrediente);
                        setShowLoteModal(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons name="add" size={16} color={colors.onSurface} />
                      <Text style={styles.actionBtnText}>Lote</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnPrimary]}
                      onPress={() => {
                        setSelectedIngrediente(ing.id_ingrediente);
                        setShowLoteModal(true);
                      }}
                      activeOpacity={0.7}
                    >
                      <MaterialIcons name="refresh" size={16} color={colors.onPrimaryContainer} />
                      <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>
                        Restock
                      </Text>
                    </TouchableOpacity>
                  </View>
                </PressableScale>
              </FadeInView>
            );
          })}
      </ScrollView>

      <PressableScale
        style={styles.fab}
        onPress={() => {
          setSelectedIngrediente("");
          setShowLoteModal(true);
        }}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        accessibilityRole="button"
        accessibilityLabel="Registrar nuevo lote"
      >
        <MaterialIcons name="add" size={28} color={colors.white} />
      </PressableScale>

      <NuevoIngredienteModal
        visible={showIngModal}
        onClose={() => setShowIngModal(false)}
        onSuccess={() => refetch()}
      />

      <RegistrarLoteModal
        visible={showLoteModal}
        onClose={() => setShowLoteModal(false)}
        initialIngredienteId={selectedIngrediente}
        ingredientes={ingredientes}
        onSuccess={(data) => navigation.navigate("LoteExitoso", data)}
      />
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
    marginBottom: spacing.xs,
  },
  nuevoIngBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: 12,
    minHeight: 40,
    borderRadius: borderRadius.full,
  },
  nuevoIngText: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.onPrimaryContainer },
  title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
  subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, marginTop: -2 },
  inputRow: {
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
  searchInput: { flex: 1, fontSize: 14, color: colors.onSurface },
  alertBanner: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "rgba(255,82,82,0.1)",
    borderWidth: 1,
    borderColor: "rgba(255,82,82,0.3)",
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    gap: spacing.sm,
  },
  alertIcon: { justifyContent: "center", alignItems: "center" },
  alertText: { flex: 1, gap: 2 },
  alertTitle: { ...typography.labelBold, color: colors.error, fontSize: 13 },
  alertDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  alertBtn: {
    backgroundColor: colors.error,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.md,
  },
  alertBtnText: { ...typography.buttonText, color: colors.white, fontSize: 12 },
  summaryGrid: { flexDirection: "row", gap: spacing.sm },
  summaryCard: {
    flex: 1,
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    alignItems: "center",
    gap: 2,
    ...shadows.sm,
  },
  summaryLabel: { ...typography.labelCaption, color: colors.onSurfaceVariant, fontSize: 11 },
  summaryValue: { ...typography.headlineMd, ...tabularNums, fontSize: 20 },
  linksRow: { gap: spacing.xs },
  moduleLink: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surfaceContainerLow,
    paddingVertical: 11,
    paddingHorizontal: spacing.md,
    borderRadius: borderRadius.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  linkLeft: { flexDirection: "row", alignItems: "center", gap: 8 },
  linkLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
  listHeader: { marginTop: spacing.sm, marginBottom: 2 },
  listTitle: { ...typography.labelBold, color: colors.primary, fontSize: 12, textTransform: "uppercase" },
  filtersRow: { flexDirection: "row", gap: spacing.base, paddingVertical: 4 },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 36,
    justifyContent: "center",
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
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
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 6,
  },
  emptyTitle: { ...typography.titleSm, fontSize: 15, color: colors.onSurface },
  emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
  emptyResetBtn: {
    marginTop: spacing.xs,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: borderRadius.full,
  },
  emptyResetText: {
    ...typography.labelBold,
    color: colors.onPrimaryContainer,
    fontSize: 12,
  },
  itemCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 8,
    ...shadows.sm,
  },
  itemCardCritical: { borderColor: "rgba(186,26,26,0.4)" },
  itemCardWarning: { borderColor: "rgba(178,106,0,0.35)" },
  itemTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  itemInfo: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  itemIcon: {
    width: 40,
    height: 40,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceContainerLow,
    justifyContent: "center",
    alignItems: "center",
  },
  itemName: { ...typography.bodySm, fontFamily: fonts.interBold, color: colors.onSurface },
  itemUnit: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  stockRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stockLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  stockValue: { ...typography.labelBold, ...tabularNums, fontSize: 13 },
  barBg: {
    height: 6,
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerHigh,
    overflow: "hidden",
  },
  barFill: { height: "100%", borderRadius: borderRadius.full },
  itemActions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.xs, paddingTop: 4 },
  actionBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: borderRadius.md,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
  },
  actionBtnPrimary: {
    backgroundColor: colors.primaryContainer,
    borderColor: colors.primaryContainer,
  },
  actionBtnText: { ...typography.labelCaption, fontFamily: fonts.interSemiBold, color: colors.onSurface },
  actionBtnTextPrimary: { fontFamily: fonts.interBold, color: colors.onPrimaryContainer },
  fab: {
    position: "absolute",
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    justifyContent: "center",
    alignItems: "center",
    ...shadows.lg,
  },
});
