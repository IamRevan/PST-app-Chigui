import { useState, useCallback, useMemo } from "react";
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
import { PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { RegistrarLoteModal, IngredienteLoteOption } from "./RegistrarLoteModal";
import { NuevoIngredienteModal } from "./NuevoIngredienteModal";
import {
  useInventario,
  useAlertasStockBajo,
  useAlertasVencimiento,
} from "../../lib/hooks/useInventario";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type InventoryFilter = "Todos" | "Stock Bajo" | "Sin Stock" | "Por Vencer";

export interface IngredienteItem extends IngredienteLoteOption {
  id_ingrediente: number;
  nombre_ing?: string;
  nombre?: string;
  unidad_medida?: string;
  unidad?: string;
  stock_actual?: number | string;
  stockActual?: number | string;
  stock_minimo?: number | string;
  stockMinimo?: number | string;
  categoria?: string | null;
}

interface AlertaVencimientoRef {
  id_ingrediente?: number;
  ingrediente?: string | { id_ingrediente?: number; nombre_ing?: string };
}

interface StockStatusBadge {
  label: string;
  barColor: string;
  textColor: string;
  pillBg: string;
  pillText: string;
  state: "out" | "low" | "ok";
}

export interface InventoryScreenProps {
  navigation: any;
}

const INVENTORY_FILTERS: InventoryFilter[] = ["Todos", "Stock Bajo", "Sin Stock", "Por Vencer"];

export const InventoryScreen = ({ navigation }: InventoryScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [search, setSearch] = useState<string>("");
  const [activeFilter, setActiveFilter] = useState<InventoryFilter>("Todos");
  const [showLoteModal, setShowLoteModal] = useState<boolean>(false);
  const [selectedIngrediente, setSelectedIngrediente] = useState<number | string>("");
  const [showIngModal, setShowIngModal] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const { data: rawIngredientes, loading, refetch } = useInventario();
  const ingredientes: IngredienteItem[] = Array.isArray(rawIngredientes)
    ? rawIngredientes
    : rawIngredientes?.ingredientes || [];
  const { data: stockBajo, refetch: refetchStock } = useAlertasStockBajo();
  const { data: rawVencimiento, refetch: refetchVenc } = useAlertasVencimiento();
  const proximosVencer: AlertaVencimientoRef[] = Array.isArray(rawVencimiento) ? rawVencimiento : [];

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchStock(), refetchVenc()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetch, refetchStock, refetchVenc]);

  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchStock();
      refetchVenc();
    }, [refetch, refetchStock, refetchVenc]),
  );

  const stockBajoCount = stockBajo?.length || 0;
  const criticalItem: IngredienteItem | null =
    stockBajo && stockBajo.length > 0 ? stockBajo[0] : null;
  const criticalNombre = criticalItem?.nombre_ing || criticalItem?.nombre || "Ingrediente";
  const criticalMinimo = criticalItem?.stock_minimo ?? criticalItem?.stockMinimo ?? 0;
  const criticalUnidad = criticalItem?.unidad_medida || criticalItem?.unidad || "";

  const expiringIds = useMemo(() => {
    const ids = new Set<number>();
    for (const a of proximosVencer) {
      const id = Number(
        typeof a.ingrediente === "object" ? a.ingrediente?.id_ingrediente : a.id_ingrediente,
      );
      if (Number.isFinite(id)) ids.add(id);
    }
    return ids;
  }, [proximosVencer]);

  const expiringNames = useMemo(() => {
    const names = new Set<string>();
    for (const a of proximosVencer) {
      const name = String(
        typeof a.ingrediente === "object"
          ? a.ingrediente?.nombre_ing || ""
          : a.ingrediente || "",
      )
        .trim()
        .toLowerCase();
      if (name) names.add(name);
    }
    return names;
  }, [proximosVencer]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredientes.filter((i) => {
      const name = (i.nombre_ing || i.nombre || "").toLowerCase();
      if (q && !name.includes(q)) return false;
      const stockActual = parseFloat(String(i.stock_actual ?? i.stockActual ?? 0));
      const stockMinimo = parseFloat(String(i.stock_minimo ?? i.stockMinimo ?? 0));
      if (activeFilter === "Sin Stock") return stockActual <= 0;
      if (activeFilter === "Stock Bajo") return stockActual <= stockMinimo;
      if (activeFilter === "Por Vencer") {
        return expiringIds.has(Number(i.id_ingrediente)) || expiringNames.has(name);
      }
      return true;
    });
  }, [ingredientes, search, activeFilter, expiringIds, expiringNames]);

  const getStockStatus = (ing: IngredienteItem): StockStatusBadge => {
    const stockActual = parseFloat(String(ing.stock_actual ?? ing.stockActual ?? 0));
    const stockMinimo = parseFloat(String(ing.stock_minimo ?? ing.stockMinimo ?? 0));
    if (stockActual <= 0) {
      return {
        label: "Sin Stock",
        barColor: colors.error,
        textColor: colors.metricText2,
        pillBg: colors.metricBg2,
        pillText: colors.metricText2,
        state: "out",
      };
    }
    if (stockActual <= stockMinimo) {
      return {
        label: "Stock Bajo",
        barColor: colors.primaryContainer,
        textColor: colors.pendiente,
        pillBg: colors.pendienteBg,
        pillText: colors.pendiente,
        state: "low",
      };
    }
    return {
      label: "Óptimo",
      barColor: colors.tertiary,
      textColor: colors.metricText4,
      pillBg: colors.metricBg4,
      pillText: colors.metricText4,
      state: "ok",
    };
  };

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
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Inventario de Materias Primas</Text>
            <Text style={styles.subtitle}>Stock disponible y control de lotes FEFO</Text>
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
          <MaterialIcons name="search" size={20} color={colors.onSurfaceVariant} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar ingrediente..."
            placeholderTextColor={colors.outline}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch("")}
              style={styles.clearBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
            >
              <MaterialIcons name="close" size={18} color={colors.onSurfaceVariant} />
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
                {criticalNombre}: por debajo del mínimo ({criticalMinimo} {criticalUnidad})
              </Text>
            </View>
            <TouchableOpacity
              style={styles.alertBtn}
              onPress={() => {
                setSelectedIngrediente(criticalItem?.id_ingrediente ?? "");
                setShowLoteModal(true);
              }}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel={`Reponer ${criticalNombre}`}
            >
              <Text style={styles.alertBtnText}>Reponer</Text>
            </TouchableOpacity>
          </View>
        )}

        {/* Resumen de Insumos y Alertas */}
        <View style={styles.summaryGrid}>
          <View style={[styles.summaryCard, { backgroundColor: colors.metricBg1, borderColor: colors.metricBorder1 }]}>
            <MaterialIcons name="kitchen" size={20} color={colors.metricText1} />
            <Text style={styles.summaryLabel}>Total Insumos</Text>
            <Text style={[styles.summaryValue, { color: colors.metricText1 }]}>
              {ingredientes?.length || 0}
            </Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: colors.metricBg2, borderColor: colors.metricBorder2 }]}>
            <MaterialIcons name="notification-important" size={20} color={colors.metricText2} />
            <Text style={styles.summaryLabel}>Alertas de Stock</Text>
            <Text style={[styles.summaryValue, { color: colors.metricText2 }]}>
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
            <View style={styles.linkRight}>
              {proximosVencer.length > 0 && (
                <View style={styles.countBadge}>
                  <Text style={styles.countBadgeText}>{proximosVencer.length}</Text>
                </View>
              )}
              <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
            </View>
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
          <Text style={styles.listCount}>{filtered.length} ítems</Text>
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
            <SkeletonBox height={140} radius={borderRadius.xl} />
            <SkeletonBox height={140} radius={borderRadius.xl} />
            <SkeletonBox height={140} radius={borderRadius.xl} />
          </View>
        )}

        {!loading && filtered.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="inventory-2" size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>
              {activeFilter === "Por Vencer" ? "Sin vencimientos próximos" : "Sin ingredientes encontrados"}
            </Text>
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
            const stockActual = parseFloat(String(ing.stock_actual ?? ing.stockActual ?? 0));
            const stockMinimo = parseFloat(String(ing.stock_minimo ?? ing.stockMinimo ?? 0));
            const unidad = ing.unidad_medida || ing.unidad || "";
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
                      <View style={styles.itemTextWrap}>
                        <Text style={styles.itemName} numberOfLines={1}>
                          {ing.nombre_ing || ing.nombre || "Ingrediente"}
                        </Text>
                        <Text style={styles.itemUnit} numberOfLines={1}>
                          Unidad: {unidad || "—"} · Mínimo: {stockMinimo}
                          {ing.categoria ? ` · ${ing.categoria}` : ""}
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.statusPill, { backgroundColor: status.pillBg }]}>
                      <Text style={[styles.statusPillText, { color: status.pillText }]}>
                        {status.label}
                      </Text>
                    </View>
                  </View>

                  <View style={styles.stockRow}>
                    <Text style={styles.stockLabel}>Stock actual disponible</Text>
                    <Text style={[styles.stockValue, { color: status.textColor }]}>
                      {stockActual} {unidad}
                    </Text>
                  </View>

                  <View style={styles.barBg}>
                    <View
                      style={[
                        styles.barFill,
                        {
                          backgroundColor: status.barColor,
                          width: `${porcentaje}%` as `${number}%`,
                        },
                      ]}
                    />
                  </View>

                  <View style={styles.itemActions}>
                    <TouchableOpacity
                      style={styles.actionBtn}
                      onPress={() =>
                        navigation.navigate("DetalleProducto", {
                          ingredienteId: ing.id_ingrediente,
                        })
                      }
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Ver lotes de ${ing.nombre_ing || "ingrediente"}`}
                    >
                      <MaterialIcons name="visibility" size={16} color={colors.onSurface} />
                      <Text style={styles.actionBtnText}>Ver lotes</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.actionBtn, styles.actionBtnPrimary]}
                      onPress={() => {
                        setSelectedIngrediente(ing.id_ingrediente);
                        setShowLoteModal(true);
                      }}
                      activeOpacity={0.7}
                      accessibilityRole="button"
                      accessibilityLabel={`Registrar lote de ${ing.nombre_ing || "ingrediente"}`}
                    >
                      <MaterialIcons name="add-box" size={16} color={colors.onPrimaryContainer} />
                      <Text style={[styles.actionBtnText, styles.actionBtnTextPrimary]}>
                        Nuevo Lote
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
        <MaterialIcons name="add" size={28} color={colors.onPrimaryContainer} />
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

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    headerTextWrap: { flex: 1 },
    nuevoIngBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: spacing.base,
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: 14,
      minHeight: 44,
      borderRadius: borderRadius.full,
    },
    nuevoIngText: {
      ...typography.labelBold,
      fontFamily: fonts.interBold,
      fontSize: 13,
      color: colors.onPrimaryContainer,
    },
    title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, marginTop: 2 },
    inputRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      gap: spacing.base,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    searchInput: {
      ...typography.bodySm,
      flex: 1,
      color: colors.onSurface,
      paddingVertical: 8,
    },
    clearBtn: {
      minWidth: 32,
      minHeight: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    alertBanner: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: isDark ? colors.metricBorder2 : colors.error,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      gap: spacing.sm,
    },
    alertIcon: { justifyContent: "center", alignItems: "center" },
    alertText: { flex: 1, gap: 2 },
    alertTitle: { ...typography.labelBold, color: colors.onErrorContainer, fontSize: 13 },
    alertDesc: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontSize: 12,
    },
    alertBtn: {
      backgroundColor: colors.error,
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: "center",
      alignItems: "center",
      borderRadius: borderRadius.md,
    },
    alertBtnText: { ...typography.buttonText, color: colors.onError, fontSize: 12 },
    summaryGrid: { flexDirection: "row", gap: spacing.sm },
    summaryCard: {
      flex: 1,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      alignItems: "center",
      gap: 4,
      ...shadows.sm,
    },
    summaryLabel: { ...typography.labelCaption, color: colors.onSurfaceVariant, fontSize: 11 },
    summaryValue: { ...typography.valueDisplay, ...tabularNums, fontSize: 22 },
    linksRow: { gap: spacing.base },
    moduleLink: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLowest,
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
    },
    linkLeft: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
    linkRight: { flexDirection: "row", alignItems: "center", gap: spacing.base },
    linkLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
    countBadge: {
      backgroundColor: colors.metricBg2,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: borderRadius.full,
    },
    countBadgeText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.metricText2,
      fontSize: 11,
    },
    listHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: spacing.sm,
      marginBottom: 2,
    },
    listTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: "uppercase",
    },
    listCount: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
    },
    filtersRow: { flexDirection: "row", gap: spacing.base, paddingVertical: 4 },
    filterPill: {
      paddingHorizontal: 16,
      minHeight: 44,
      justifyContent: "center",
      alignItems: "center",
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
      ...typography.labelBold,
      fontFamily: fonts.interSemiBold,
      fontSize: 13,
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
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
    },
    emptyTitle: { ...typography.titleSm, fontSize: 15, color: colors.onSurface },
    emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
    emptyResetBtn: {
      marginTop: spacing.xs,
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: spacing.md,
      minHeight: 44,
      justifyContent: "center",
      borderRadius: borderRadius.full,
    },
    emptyResetText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    itemCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
      ...shadows.sm,
    },
    itemCardCritical: { borderColor: colors.metricBorder2 },
    itemCardWarning: { borderColor: colors.metricBorder1 },
    itemTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.base,
    },
    itemInfo: { flexDirection: "row", alignItems: "center", gap: spacing.sm, flex: 1 },
    itemTextWrap: { flex: 1 },
    itemIcon: {
      width: 42,
      height: 42,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: "center",
      alignItems: "center",
    },
    itemName: { ...typography.productTitle, fontSize: 15, color: colors.onSurface },
    itemUnit: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    statusPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
    },
    statusPillText: {
      ...typography.metadata,
      fontFamily: fonts.interBold,
      fontSize: 11,
      textTransform: "uppercase",
      letterSpacing: 0.3,
    },
    stockRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    stockLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    stockValue: { ...typography.labelBold, ...tabularNums, fontSize: 14 },
    barBg: {
      height: 8,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
      overflow: "hidden",
    },
    barFill: { height: "100%", borderRadius: borderRadius.full },
    itemActions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: spacing.base,
      paddingTop: spacing.xs,
    },
    actionBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingHorizontal: 14,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    actionBtnPrimary: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    actionBtnText: {
      ...typography.labelBold,
      fontFamily: fonts.interSemiBold,
      fontSize: 12,
      color: colors.onSurface,
    },
    actionBtnTextPrimary: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    fab: {
      position: "absolute",
      bottom: 24,
      right: 20,
      width: 56,
      height: 56,
      borderRadius: 28,
      backgroundColor: colors.primaryContainer,
      justifyContent: "center",
      alignItems: "center",
      ...shadows.lg,
    },
  });
