import { useState, useEffect, useMemo, useRef } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import ReanimatedSwipeable from "react-native-gesture-handler/ReanimatedSwipeable";
import type { SwipeableMethods } from "react-native-gesture-handler/ReanimatedSwipeable";
import { useReducedMotion } from "react-native-reanimated";
import { ArrowLeft, Plus, ShoppingCart, Check, Trash2, RotateCcw } from "lucide-react-native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, Input, Icon, Sheet, useToast } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useListasCompras } from "../../lib/hooks/useCompras";
import { useInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";
import { invalidatePanQueoQueries } from "../../lib/queryClient";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type CompraItemStatus = "Pendiente" | "Comprado";

export interface IngredienteCompraRef {
  id_ingrediente: number;
  nombre_ing?: string;
  unidad_medida?: string;
}

export interface DetalleListaCompraItem {
  id_detalle_lista: number;
  id_ingrediente: number;
  cantidad_sugerida: number | string;
  cantidad_comprada?: number | string;
  precio_estimado_unitario?: number | string;
  status: CompraItemStatus;
  Ingrediente?: IngredienteCompraRef;
}

export interface ListaComprasScreenProps {
  navigation: any;
}

export const ListaComprasScreen = ({ navigation }: ListaComprasScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();
  const reduceMotion = useReducedMotion();
  const swipeRefs = useRef<Record<number, SwipeableMethods | null>>({});

  const { data: listas, loading, refetch } = useListasCompras("Borrador");
  const { format } = useCurrency();
  const listaActiva = listas && listas.length > 0 ? listas[0] : null;
  const [localItems, setLocalItems] = useState<DetalleListaCompraItem[]>([]);

  const { data: ingredientes } = useInventario();

  const [showAdd, setShowAdd] = useState<boolean>(false);
  const [selectedIng, setSelectedIng] = useState<IngredienteCompraRef | null>(null);
  const [newQty, setNewQty] = useState<string>("");
  const [newPrice, setNewPrice] = useState<string>("");
  const [saving, setSaving] = useState<boolean>(false);
  const [completing, setCompleting] = useState<boolean>(false);

  useEffect(() => {
    if (
      !loading &&
      listaActiva &&
      localItems.length === 0 &&
      listaActiva.DetalleListaCompras
    ) {
      setLocalItems(
        listaActiva.DetalleListaCompras.map((d: any) => ({
          ...d,
          status:
            parseFloat(String(d.cantidad_comprada || 0)) > 0 ? "Comprado" : "Pendiente",
        })),
      );
    }
  }, [loading, listaActiva, localItems.length]);

  const toggleItem = (id: number) => {
    swipeRefs.current[id]?.close();
    setLocalItems((prev) =>
      prev.map((item) => {
        if (item.id_detalle_lista === id) {
          const esComprado = item.status === "Comprado";
          if (esComprado) {
            return { ...item, status: "Pendiente", cantidad_comprada: 0 };
          }
          return {
            ...item,
            status: "Comprado",
            cantidad_comprada: item.cantidad_sugerida,
          };
        }
        return item;
      }),
    );
  };

  const removeItem = (id: number) => {
    swipeRefs.current[id]?.close();
    setLocalItems((prev) => prev.filter((item) => item.id_detalle_lista !== id));
    showToast("Ítem eliminado de la lista.", "info");
  };

  const addItem = () => {
    if (!selectedIng || !newQty.trim()) {
      showToast("Ingrediente y cantidad son obligatorios.", "error");
      return;
    }
    const newItem: DetalleListaCompraItem = {
      id_detalle_lista: Date.now(),
      id_ingrediente: selectedIng.id_ingrediente,
      cantidad_sugerida: newQty,
      precio_estimado_unitario: newPrice || 0,
      status: "Pendiente",
      Ingrediente: selectedIng,
    };
    setLocalItems([...localItems, newItem]);
    setSelectedIng(null);
    setNewQty("");
    setNewPrice("");
    setShowAdd(false);
  };

  const guardarEnBackend = async () => {
    if (localItems.length === 0) {
      throw new Error("Agrega al menos un ítem a la lista");
    }
    const detalles = localItems.map((i) => ({
      id_ingrediente: i.id_ingrediente,
      cantidad_sugerida: i.cantidad_sugerida,
      cantidad_comprada:
        i.status === "Comprado"
          ? parseFloat(String(i.cantidad_comprada || 0)) || parseFloat(String(i.cantidad_sugerida || 0))
          : 0,
      precio_estimado_unitario: i.precio_estimado_unitario,
    }));

    if (listaActiva) {
      const res = await apiClient.patch(
        ENDPOINTS.LISTA_COMPRA_BY_ID(listaActiva.id_lista),
        { estado_lista: "Borrador", detalles },
      );
      await invalidatePanQueoQueries(["compras"]);
      const data = res.data?.data;
      if (data?.DetalleListaCompras) {
        setLocalItems(
          data.DetalleListaCompras.map((d: any) => ({
            ...d,
            status: parseFloat(String(d.cantidad_comprada || 0)) > 0 ? "Comprado" : "Pendiente",
          })),
        );
      }
      return data;
    }

    const res = await apiClient.post(ENDPOINTS.LISTAS_COMPRAS, {
      estado_lista: "Borrador",
      detalles,
    });
    await invalidatePanQueoQueries(["compras"]);
    refetch();
    const data = res.data?.data;
    if (data?.DetalleListaCompras) {
      setLocalItems(
        data.DetalleListaCompras.map((d: any) => ({
          ...d,
          status: parseFloat(String(d.cantidad_comprada || 0)) > 0 ? "Comprado" : "Pendiente",
        })),
      );
    }
    return data;
  };

  const handleGuardar = async () => {
    setSaving(true);
    try {
      await guardarEnBackend();
      showToast("Lista de compras guardada como borrador.", "success");
    } catch (err: any) {
      showToast(err?.message || "No se pudo guardar la lista", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleCompletar = async () => {
    const compradosCount = localItems.filter(
      (i) => i.status === "Comprado",
    ).length;
    if (compradosCount === 0) {
      showToast("No has marcado ningún ítem como comprado.", "info");
      return;
    }

    setCompleting(true);
    try {
      const data = await guardarEnBackend();
      const idLista = listaActiva?.id_lista || data?.id_lista || data?.id;
      if (!idLista) {
        showToast("No se pudo guardar la lista antes de completarla.", "error");
        return;
      }
      await apiClient.patch(ENDPOINTS.LISTA_COMPRA_COMPLETAR(idLista));
      await invalidatePanQueoQueries(["compras", "inventario", "reportes"]);
      showToast("Lista convertida en adquisición. Se han creado los lotes.", "success");
      navigation.navigate("Tabs", { screen: "Inventario" });
    } catch (err: any) {
      showToast(err?.message || "No se pudo procesar la adquisición", "error");
    } finally {
      setCompleting(false);
    }
  };

  const pendientes = localItems.filter((i) => i.status === "Pendiente").length;
  const comprados = localItems.filter((i) => i.status === "Comprado").length;
  const totalEst = localItems.reduce(
    (sum, i) =>
      sum +
      parseFloat(String(i.cantidad_sugerida || 0)) *
        parseFloat(String(i.precio_estimado_unitario || 0)),
    0,
  );

  const ingredientesList: IngredienteCompraRef[] = Array.isArray(ingredientes) ? ingredientes : [];

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Lista de Compras</Text>
            <Text style={styles.subtitle}>Planificación e ingreso automático FEFO</Text>
          </View>
          <TouchableOpacity
            onPress={() => setShowAdd(true)}
            style={styles.addBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Agregar ítem a la lista de compras"
          >
            <Icon icon={Plus} size={22} color={colors.onPrimaryContainer} />
          </TouchableOpacity>
        </View>

        <View style={styles.summaryCard}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Pendientes</Text>
            <Text style={styles.summaryValue}>{pendientes}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Comprados</Text>
            <Text style={[styles.summaryValue, { color: colors.tertiary }]}>{comprados}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Total Est.</Text>
            <Text style={[styles.summaryValue, { color: colors.primary }]} numberOfLines={1}>
              {format(totalEst)}
            </Text>
          </View>
        </View>

        {loading && (
          <Text style={styles.loadingText}>Cargando lista activa...</Text>
        )}

        {!loading && localItems.length === 0 && (
          <View style={styles.emptyCard}>
            <Icon icon={ShoppingCart} size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin ítems en la lista</Text>
            <Text style={styles.emptyText}>
              Agrega insumos para planificar tu próxima compra de inventario.
            </Text>
            <Button
              title="+ Agregar Ítem"
              variant="primary"
              onPress={() => setShowAdd(true)}
            />
          </View>
        )}

        <View style={styles.list}>
          {localItems.map((item) => {
            const done = item.status === "Comprado";
            const itemName = item.Ingrediente?.nombre_ing || `Ingrediente #${item.id_ingrediente}`;
            return (
              <ReanimatedSwipeable
                key={item.id_detalle_lista}
                ref={(ref) => {
                  swipeRefs.current[item.id_detalle_lista] = ref;
                }}
                friction={reduceMotion ? 1 : 2}
                overshootLeft={false}
                overshootRight={false}
                leftThreshold={56}
                rightThreshold={56}
                renderLeftActions={() => (
                  <TouchableOpacity
                    style={[
                      styles.swipeAction,
                      done ? styles.swipeActionUndo : styles.swipeActionDone,
                    ]}
                    onPress={() => toggleItem(item.id_detalle_lista)}
                    accessibilityRole="button"
                    accessibilityLabel={done ? `Marcar ${itemName} como pendiente` : `Marcar ${itemName} como comprado`}
                  >
                    <Icon
                      icon={done ? RotateCcw : Check}
                      size={18}
                      color={done ? colors.onPrimaryContainer : colors.onTertiaryContainer}
                    />
                    <Text
                      style={[
                        styles.swipeActionText,
                        { color: done ? colors.onPrimaryContainer : colors.onTertiaryContainer },
                      ]}
                    >
                      {done ? "Pendiente" : "Comprado"}
                    </Text>
                  </TouchableOpacity>
                )}
                renderRightActions={() => (
                  <TouchableOpacity
                    style={[styles.swipeAction, styles.swipeActionDelete]}
                    onPress={() => removeItem(item.id_detalle_lista)}
                    accessibilityRole="button"
                    accessibilityLabel={`Eliminar ${itemName} de la lista`}
                  >
                    <Icon icon={Trash2} size={18} color={colors.onErrorContainer} />
                    <Text style={[styles.swipeActionText, { color: colors.onErrorContainer }]}>
                      Eliminar
                    </Text>
                  </TouchableOpacity>
                )}
              >
                <TouchableOpacity
                  style={[styles.itemCard, done && styles.itemCardDone]}
                  onPress={() => toggleItem(item.id_detalle_lista)}
                  activeOpacity={0.75}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: done }}
                  accessibilityLabel={`Marcar ${itemName}`}
                >
                  <View style={styles.itemLeft}>
                    <View style={styles.checkboxTouch}>
                      <View style={[styles.checkbox, done && styles.checkboxDone]}>
                        {done && (
                          <Icon
                            icon={Check}
                            size={16}
                            color={colors.onTertiaryContainer}
                          />
                        )}
                      </View>
                    </View>
                    <View style={styles.itemInfo}>
                      <Text style={[styles.itemName, done && styles.itemNameDone]}>
                        {itemName}
                      </Text>
                      <Text style={styles.itemMeta}>
                        {item.cantidad_sugerida} {item.Ingrediente?.unidad_medida || ""} · {format(item.precio_estimado_unitario)}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.itemRight}>
                    <View style={[styles.statusBadge, done ? styles.badgeOk : styles.badgeWarn]}>
                      <Text style={[styles.statusBadgeText, { color: done ? colors.metricText4 : colors.metricText1 }]}>
                        {done ? "Comprado" : "Pendiente"}
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={styles.deleteBtn}
                      onPress={() => removeItem(item.id_detalle_lista)}
                      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                      accessibilityRole="button"
                      accessibilityLabel={`Eliminar ${itemName}`}
                    >
                      <Icon icon={Trash2} size={16} color={colors.error} />
                    </TouchableOpacity>
                  </View>
                </TouchableOpacity>
              </ReanimatedSwipeable>
            );
          })}
        </View>

        {localItems.length > 0 && (
          <View style={styles.footerActions}>
            <Button
              title={saving ? "Guardando..." : "Guardar Borrador"}
              variant="outline"
              onPress={handleGuardar}
              disabled={saving || completing}
            />
            <Button
              title={
                completing
                  ? "Procesando..."
                  : "Finalizar Compra y Convertir a Lotes"
              }
              variant="primary"
              onPress={handleCompletar}
              disabled={saving || completing}
            />
          </View>
        )}
      </ScrollView>

      <Sheet
        visible={showAdd}
        onClose={() => setShowAdd(false)}
        title="Nuevo ítem de compra"
        scrollable
      >
        <View style={styles.modalContent}>
          <Text style={styles.modalLabel}>Ingrediente</Text>
          <ScrollView
            style={styles.ingScroll}
            nestedScrollEnabled
            keyboardShouldPersistTaps="handled"
          >
            {ingredientesList.map((i) => {
              const selected = selectedIng?.id_ingrediente === i.id_ingrediente;
              return (
                <TouchableOpacity
                  key={i.id_ingrediente}
                  style={[styles.ingOption, selected && styles.ingOptionActive]}
                  onPress={() => setSelectedIng(i)}
                >
                  <Text style={[styles.ingOptionText, selected && styles.ingOptionTextActive]}>
                    {i.nombre_ing} ({i.unidad_medida})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <Input
            label="Cantidad"
            value={newQty}
            onChangeText={setNewQty}
            placeholder="Ej: 25"
            keyboardType="decimal-pad"
          />
          <Input
            label="Precio estimado unitario (USD)"
            value={newPrice}
            onChangeText={setNewPrice}
            placeholder="Ej: 4.50"
            keyboardType="decimal-pad"
          />
          <Button
            title="Agregar a la lista"
            variant="primary"
            onPress={addItem}
            style={styles.modalSubmit}
          />
        </View>
      </Sheet>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
    modalContent: { paddingBottom: spacing.lg, gap: spacing.base },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
      paddingTop: 4,
      marginBottom: spacing.xs,
    },
    headerTextWrap: { flex: 1 },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: "center",
      alignItems: "center",
    },
    addBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.primaryContainer,
      justifyContent: "center",
      alignItems: "center",
    },
    title: { ...typography.headlineMd, fontSize: 19, color: colors.onSurface },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    summaryCard: {
      flexDirection: "row",
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      ...shadows.sm,
      alignItems: "center",
    },
    summaryItem: { flex: 1, alignItems: "center", gap: spacing.xs },
    summaryLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    summaryValue: {
      ...typography.titleSm,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 16,
    },
    summaryDivider: {
      width: 1,
      height: 40,
      backgroundColor: colors.borderWarm,
    },
    loadingText: {
      ...typography.bodySm,
      textAlign: "center",
      padding: 20,
      color: colors.onSurfaceVariant,
    },
    emptyCard: {
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.sm,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface },
    emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
    list: { gap: spacing.base },
    itemCard: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
      ...shadows.sm,
    },
    itemCardDone: { opacity: 0.7 },
    itemLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.base,
      flex: 1,
    },
    checkboxTouch: {
      width: 32,
      height: 44,
      justifyContent: "center",
      alignItems: "center",
    },
    checkbox: {
      width: 26,
      height: 26,
      borderRadius: borderRadius.sm,
      borderWidth: 2,
      borderColor: colors.outline,
      alignItems: "center",
      justifyContent: "center",
    },
    checkboxDone: {
      backgroundColor: colors.tertiaryContainer,
      borderColor: colors.tertiary,
    },
    itemInfo: { gap: 2, flex: 1 },
    itemName: {
      ...typography.bodyMd,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      fontSize: 14,
    },
    itemNameDone: {
      textDecorationLine: "line-through",
      color: colors.onSurfaceVariant,
    },
    itemMeta: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    itemRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    deleteBtn: {
      width: 36,
      height: 36,
      borderRadius: borderRadius.md,
      alignItems: "center",
      justifyContent: "center",
    },
    swipeAction: {
      width: 96,
      borderRadius: borderRadius.xl,
      alignItems: "center",
      justifyContent: "center",
      gap: 4,
      paddingHorizontal: 8,
    },
    swipeActionDone: {
      marginRight: 8,
      backgroundColor: colors.tertiaryContainer,
    },
    swipeActionUndo: {
      marginRight: 8,
      backgroundColor: colors.primaryContainer,
    },
    swipeActionDelete: {
      marginLeft: 8,
      backgroundColor: colors.errorContainer,
    },
    swipeActionText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      fontSize: 11,
      textAlign: "center",
    },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    badgeOk: { backgroundColor: colors.metricBg4 },
    badgeWarn: { backgroundColor: colors.metricBg1 },
    statusBadgeText: {
      ...typography.metadata,
      fontFamily: fonts.interBold,
      fontSize: 10,
      textTransform: "uppercase",
    },
    footerActions: { gap: spacing.sm, marginTop: spacing.xs },
    modalLabel: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.xs,
    },
    ingScroll: { maxHeight: 160, marginBottom: spacing.sm },
    ingOption: {
      padding: spacing.sm,
      minHeight: 44,
      justifyContent: "center",
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.md,
      marginBottom: spacing.base,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    ingOptionActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    ingOptionText: { ...typography.bodySm, color: colors.onSurface },
    ingOptionTextActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    modalSubmit: { marginTop: spacing.xs },
  });
