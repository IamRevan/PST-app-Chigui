import { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, ErrorMessage, SkeletonBox } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { ResumenPedidoModal } from "./ResumenPedidoModal";
import { useRecetas } from "../../lib/hooks/useRecetas";
import { useCurrency } from "../../lib/currency";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

interface ScreenProps {
  navigation: any;
  route?: {
    params?: {
      clienteId?: number | string;
    };
  };
}

export interface RecetaCatalogoItem {
  id_receta: number;
  nombre_receta: string;
  precio_sugerido?: number | string | null;
  rendimiento?: string | null;
  RecetaIngredientes?: unknown[];
  Ingredientes?: unknown[];
}

export interface SelectedRecetaItem extends RecetaCatalogoItem {
  cantidad: number;
  precio_unitario: number;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

export const NuevoPedidoScreen = ({ navigation, route }: ScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { data: rawRecetas, loading } = useRecetas();
  const { format } = useCurrency();
  const recetas: RecetaCatalogoItem[] = Array.isArray(rawRecetas)
    ? rawRecetas
    : (rawRecetas as { recetas?: RecetaCatalogoItem[] } | null)?.recetas || [];
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<SelectedRecetaItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showResumen, setShowResumen] = useState(false);

  const clienteId = route?.params?.clienteId || "";

  const toggleProduct = (receta: RecetaCatalogoItem) => {
    setSelected((prev) => {
      const exists = prev.find((p) => p.id_receta === receta.id_receta);
      if (exists) {
        return prev.filter((p) => p.id_receta !== receta.id_receta);
      }
      const precioBase = toNum(receta.precio_sugerido);
      return [
        ...prev,
        {
          ...receta,
          cantidad: 1,
          precio_unitario: precioBase,
          id_receta: receta.id_receta,
        },
      ];
    });
  };

  const updateCantidad = (id: number, delta: number) => {
    setSelected((prev) =>
      prev.map((p) =>
        p.id_receta === id
          ? { ...p, cantidad: Math.max(1, p.cantidad + delta) }
          : p,
      ),
    );
  };

  const total = selected.reduce(
    (sum, p) =>
      sum +
      toNum(p.precio_unitario != null ? p.precio_unitario : p.precio_sugerido) *
        p.cantidad,
    0,
  );

  const filtered = recetas.filter((r) =>
    (r.nombre_receta || "").toLowerCase().includes(search.trim().toLowerCase()),
  );

  const handleContinuar = () => {
    if (selected.length === 0) {
      setError("Selecciona al menos una receta para el pedido.");
      return;
    }
    setError(null);
    setShowResumen(true);
  };

  const handleSuccess = (pedido: any) => {
    setShowResumen(false);
    navigation.navigate("PedidoExitoso", { pedido });
  };

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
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
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>Nuevo Pedido</Text>
            <Text style={styles.subtitle}>Selección multi-receta con validación FIFO</Text>
          </View>
        </View>

        <ErrorMessage message={error} />

        <View style={styles.searchBox}>
          <MaterialIcons name="search" size={20} color={colors.onSurfaceVariant} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar recetas en catálogo..."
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

        {loading && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={86} radius={borderRadius.xl} />
            <SkeletonBox height={86} radius={borderRadius.xl} />
            <SkeletonBox height={86} radius={borderRadius.xl} />
          </View>
        )}

        {!loading && filtered.length === 0 && (
          <View style={styles.emptyCard}>
            <MaterialIcons name="bakery-dining" size={36} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin recetas disponibles</Text>
            <Text style={styles.emptyDesc}>
              {search.trim()
                ? `No se encontraron recetas para "${search.trim()}".`
                : "Crea una receta primero para registrar pedidos."}
            </Text>
          </View>
        )}

        {!loading &&
          filtered.map((receta) => {
            const isSelected = selected.find(
              (p) => p.id_receta === receta.id_receta,
            );
            const numIngs =
              receta.RecetaIngredientes?.length || receta.Ingredientes?.length || 0;
            return (
              <View
                key={receta.id_receta}
                style={[
                  styles.productCard,
                  Boolean(isSelected) && styles.productCardSelected,
                ]}
              >
                <TouchableOpacity
                  style={styles.productLeft}
                  onPress={() => toggleProduct(receta)}
                  activeOpacity={0.7}
                >
                  <View
                    style={[
                      styles.productIcon,
                      Boolean(isSelected) && styles.productIconSelected,
                    ]}
                  >
                    <MaterialIcons
                      name="cake"
                      size={22}
                      color={isSelected ? colors.onPrimaryContainer : colors.primary}
                    />
                  </View>
                  <View style={styles.productInfo}>
                    <Text style={styles.productName}>{receta.nombre_receta}</Text>
                    <View style={styles.metaBadgeRow}>
                      <View style={styles.metaBadgeChip}>
                        {numIngs === 0 && (
                          <MaterialIcons name="warning-amber" size={12} color={colors.error} />
                        )}
                        <Text
                          style={[
                            styles.metaBadgeText,
                            numIngs === 0 && { color: colors.error },
                          ]}
                        >
                          {numIngs === 0 ? "Sin ingredientes" : `${numIngs} ingred.`}
                        </Text>
                      </View>
                      <Text style={styles.metaBadge}>
                        {receta.rendimiento || "1 porción"}
                      </Text>
                    </View>
                    <Text style={styles.productPrice}>
                      {format(receta.precio_sugerido || 0)}
                    </Text>
                  </View>
                </TouchableOpacity>

                {isSelected ? (
                  <View style={styles.productControls}>
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        style={styles.stepperBtn}
                        onPress={() => updateCantidad(receta.id_receta, -1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Disminuir cantidad de ${receta.nombre_receta}`}
                      >
                        <MaterialIcons name="remove" size={18} color={colors.onSurface} />
                      </TouchableOpacity>
                      <Text style={styles.stepperValue}>{isSelected.cantidad}</Text>
                      <TouchableOpacity
                        style={[styles.stepperBtn, styles.stepperBtnPlus]}
                        onPress={() => updateCantidad(receta.id_receta, 1)}
                        accessibilityRole="button"
                        accessibilityLabel={`Aumentar cantidad de ${receta.nombre_receta}`}
                      >
                        <MaterialIcons name="add" size={18} color={colors.onPrimaryContainer} />
                      </TouchableOpacity>
                    </View>
                  </View>
                ) : (
                  <TouchableOpacity
                    style={styles.addBtn}
                    onPress={() => toggleProduct(receta)}
                    accessibilityRole="button"
                    accessibilityLabel={`Agregar ${receta.nombre_receta} al pedido`}
                  >
                    <MaterialIcons name="add" size={22} color={colors.primary} />
                  </TouchableOpacity>
                )}
              </View>
            );
          })}

        {selected.length > 0 && (
          <View style={styles.footerSticky}>
            <View style={styles.footerTotalBox}>
              <Text style={styles.footerTotalLabel}>Total estimado</Text>
              <Text style={styles.footerTotalVal}>{format(total)}</Text>
            </View>
            <Button
              title={`Continuar (${selected.length} ${selected.length === 1 ? "receta" : "recetas"})`}
              onPress={handleContinuar}
              variant="primary"
              style={styles.continuarBtn}
            />
          </View>
        )}
      </ScrollView>

      <ResumenPedidoModal
        visible={showResumen}
        onClose={() => setShowResumen(false)}
        onSuccess={handleSuccess}
        selected={selected}
        total={total}
        initialClienteId={clienteId}
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 104, gap: spacing.sm },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginBottom: 2,
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      justifyContent: "center",
      alignItems: "flex-start",
    },
    title: { ...typography.headlineMd, color: colors.onSurface, fontSize: 20 },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    searchBox: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 46,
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
    clearBtn: {
      width: 32,
      height: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    skeletonList: { gap: spacing.sm },
    emptyCard: {
      padding: spacing.xl,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: "center",
      gap: 6,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 15 },
    emptyDesc: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
    productCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 10,
      ...(isDark ? {} : shadows.sm),
    },
    productCardSelected: {
      borderColor: colors.primaryContainer,
      backgroundColor: colors.pillBg,
    },
    productLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
    productIcon: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      justifyContent: "center",
      alignItems: "center",
    },
    productIconSelected: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    productInfo: { flex: 1, gap: 3 },
    productName: {
      ...typography.bodySm,
      fontFamily: fonts.interBold,
      color: colors.onSurface,
      fontSize: 14,
    },
    metaBadgeRow: { flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" },
    metaBadgeChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: colors.surfaceContainerLow,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: borderRadius.full,
    },
    metaBadgeText: {
      ...typography.metadata,
      ...tabularNums,
      fontSize: 10.5,
      color: colors.onSurfaceVariant,
    },
    metaBadge: {
      ...typography.metadata,
      ...tabularNums,
      fontSize: 10.5,
      color: colors.onSurfaceVariant,
      backgroundColor: colors.surfaceContainerLow,
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: borderRadius.full,
    },
    productPrice: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13,
      marginTop: 2,
    },
    productControls: { alignItems: "flex-end" },
    stepper: { flexDirection: "row", alignItems: "center", gap: 8 },
    stepperBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: "center",
      justifyContent: "center",
    },
    stepperBtnPlus: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    stepperValue: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      minWidth: 22,
      textAlign: "center",
      fontSize: 15,
    },
    addBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    footerSticky: {
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      marginTop: spacing.sm,
      borderWidth: 1,
      borderColor: colors.primaryContainer,
      ...(isDark ? {} : shadows.md),
    },
    footerTotalBox: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: spacing.sm,
      gap: 8,
    },
    footerTotalLabel: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    footerTotalVal: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.primary,
      fontSize: 17,
      flexShrink: 1,
      textAlign: "right",
    },
    continuarBtn: { width: "100%" },
  });
