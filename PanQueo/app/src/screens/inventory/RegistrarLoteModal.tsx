import { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Button, Input, ErrorMessage } from "../../components/ui";
import { SheetModal } from "../../components/ui/Modal";
import { fonts, typography, spacing, borderRadius, tabularNums } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useRegistrarLoteMutation } from "../../lib/hooks/useInventario";
import { hoyLocalISO } from "../../lib/utils/constants";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type MonedaCompra = "USD" | "Bs";

export interface IngredienteLoteOption {
  id_ingrediente: number;
  nombre_ing?: string;
  unidad_medida?: string;
  stock_actual?: number | string;
}

export interface LoteRegistradoSuccessData {
  nombre: string;
  unidad: string;
  cantidad: number;
  tipo: string;
}

export interface RegistrarLoteModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (data: LoteRegistradoSuccessData) => void;
  initialIngredienteId?: number | string;
  ingredientes?: IngredienteLoteOption[];
}

const MONEDAS: Array<{ key: MonedaCompra; label: string }> = [
  { key: "USD", label: "USD ($)" },
  { key: "Bs", label: "Bolívares (Bs.)" },
];

export const RegistrarLoteModal = ({
  visible,
  onClose,
  onSuccess,
  initialIngredienteId = "",
  ingredientes = [],
}: RegistrarLoteModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [ingredienteId, setIngredienteId] = useState<number | string>(initialIngredienteId);
  const [ingSearch, setIngSearch] = useState<string>("");
  const [showSelector, setShowSelector] = useState<boolean>(false);
  const [moneda, setMoneda] = useState<MonedaCompra>("USD");
  const [form, setForm] = useState({
    cantidad_actual: "",
    fecha_venc: "",
    precio_compra: "",
  });
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const registrarLoteMutation = useRegistrarLoteMutation();

  useEffect(() => {
    if (visible) {
      setIngredienteId(initialIngredienteId || "");
      setShowSelector(false);
      setIngSearch("");
      setMoneda("USD");
      setError(null);
    }
  }, [visible, initialIngredienteId]);

  const ingredienteActual = ingredientes.find(
    (i) => String(i.id_ingrediente) === String(ingredienteId),
  );

  const ingredientesFiltrados = ingredientes.filter((i) => {
    if (!ingSearch.trim()) return true;
    return (i.nombre_ing || "").toLowerCase().includes(ingSearch.toLowerCase());
  });

  const handleSubmit = async () => {
    if (!ingredienteId) {
      setError("Selecciona un ingrediente para el lote.");
      return;
    }
    const cantNum = parseFloat(form.cantidad_actual);
    if (!Number.isFinite(cantNum) || cantNum <= 0) {
      setError("Ingresa una cantidad válida mayor a 0.");
      return;
    }
    const fechaVenc = form.fecha_venc.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaVenc)) {
      setError("Ingresa la fecha de vencimiento en formato YYYY-MM-DD.");
      return;
    }
    if (form.precio_compra.trim()) {
      const precioNum = parseFloat(form.precio_compra);
      if (!Number.isFinite(precioNum) || precioNum < 0) {
        setError("Ingresa un precio de compra válido.");
        return;
      }
    }

    setSaving(true);
    setError(null);
    try {
      const payload: {
        id_ingrediente: number;
        cantidad_actual: number;
        cantidad_inicial: number;
        fecha_ingreso: string;
        fecha_venc: string;
        moneda: MonedaCompra;
        precio_compra_unitario?: number;
      } = {
        id_ingrediente: Number(ingredienteId),
        cantidad_actual: cantNum,
        cantidad_inicial: cantNum,
        fecha_ingreso: hoyLocalISO(),
        fecha_venc: fechaVenc,
        moneda,
      };
      if (form.precio_compra.trim()) {
        payload.precio_compra_unitario = parseFloat(form.precio_compra);
      }
      await registrarLoteMutation.mutateAsync(payload);
      onSuccess?.({
        nombre: ingredienteActual?.nombre_ing || "Ingrediente",
        unidad: ingredienteActual?.unidad_medida || "",
        cantidad: cantNum,
        tipo: "entrada",
      });
      setForm({ cantidad_actual: "", fecha_venc: "", precio_compra: "" });
      setIngredienteId(initialIngredienteId || "");
      setMoneda("USD");
      onClose();
    } catch (err: any) {
      setError(err?.message || "Error al guardar el lote");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={() => {
        if (showSelector) {
          setShowSelector(false);
        } else {
          onClose();
        }
      }}
      title={showSelector ? "Seleccionar Ingrediente" : "Registrar Nuevo Lote"}
    >
      {showSelector ? (
        <View style={styles.selectorView}>
          <TouchableOpacity
            style={styles.selectorBackBtn}
            onPress={() => setShowSelector(false)}
            accessibilityRole="button"
            accessibilityLabel="Volver al formulario de lote"
          >
            <MaterialIcons name="arrow-back" size={18} color={colors.primary} />
            <Text style={styles.selectorBackText}>Volver al formulario</Text>
          </TouchableOpacity>
          <Input
            value={ingSearch}
            onChangeText={setIngSearch}
            placeholder="Buscar ingrediente..."
          />
          <ScrollView style={styles.selectorList} keyboardShouldPersistTaps="handled">
            {ingredientesFiltrados.length === 0 && (
              <Text style={styles.selectorEmpty}>
                No hay ingredientes que coincidan
              </Text>
            )}
            {ingredientesFiltrados.map((i) => {
              const selected = String(i.id_ingrediente) === String(ingredienteId);
              return (
                <TouchableOpacity
                  key={i.id_ingrediente}
                  style={[
                    styles.selectorItem,
                    selected && styles.selectorItemActive,
                  ]}
                  onPress={() => {
                    setIngredienteId(i.id_ingrediente);
                    setShowSelector(false);
                    setIngSearch("");
                    setError(null);
                  }}
                >
                  <View style={styles.selectorItemLeft}>
                    <Text
                      style={[
                        styles.selectorItemName,
                        selected && styles.selectorItemNameActive,
                      ]}
                    >
                      {i.nombre_ing}
                    </Text>
                    <Text
                      style={[
                        styles.selectorItemMeta,
                        selected && styles.selectorItemMetaActive,
                      ]}
                    >
                      Stock actual: {parseFloat(String(i.stock_actual ?? 0))} {i.unidad_medida}
                    </Text>
                  </View>
                  {selected && (
                    <MaterialIcons name="check-circle" size={20} color={colors.onPrimaryContainer} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : (
        <ScrollView
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          contentContainerStyle={styles.content}
        >
          <ErrorMessage message={error} />

          <Text style={styles.fieldLabel}>Ingrediente</Text>
          <TouchableOpacity
            style={styles.selectorBtn}
            onPress={() => setShowSelector(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Seleccionar ingrediente"
          >
            <View style={styles.selectorBtnLeft}>
              <MaterialIcons name="inventory" size={18} color={colors.onSurfaceVariant} />
              <Text
                style={[
                  styles.selectorBtnText,
                  !ingredienteActual && styles.selectorBtnPlaceholder,
                ]}
              >
                {ingredienteActual
                  ? ingredienteActual.nombre_ing
                  : "Seleccionar ingrediente"}
              </Text>
            </View>
            <MaterialIcons name="expand-more" size={20} color={colors.onSurfaceVariant} />
          </TouchableOpacity>

          <View style={styles.row}>
            <View style={styles.half}>
              <Input
                label="Cantidad"
                value={form.cantidad_actual}
                onChangeText={(v: string) => {
                  setForm({ ...form, cantidad_actual: v });
                  setError(null);
                }}
                placeholder="Ej: 10"
                keyboardType="decimal-pad"
              />
            </View>
            <View style={styles.half}>
              <Input
                label="Vencimiento"
                value={form.fecha_venc}
                onChangeText={(v: string) => {
                  setForm({ ...form, fecha_venc: v });
                  setError(null);
                }}
                placeholder="YYYY-MM-DD"
              />
            </View>
          </View>

          <Text style={styles.fieldLabel}>Moneda del precio de compra</Text>
          <View style={styles.currencyRow}>
            {MONEDAS.map((m) => {
              const active = moneda === m.key;
              return (
                <TouchableOpacity
                  key={m.key}
                  style={[styles.currencyChip, active && styles.currencyChipActive]}
                  onPress={() => setMoneda(m.key)}
                  activeOpacity={0.7}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.currencyChipText, active && styles.currencyChipTextActive]}>
                    {m.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <Input
            label={`Precio de compra (${moneda}, opcional)`}
            value={form.precio_compra}
            onChangeText={(v: string) => {
              setForm({ ...form, precio_compra: v });
              setError(null);
            }}
            placeholder="0.00"
            keyboardType="decimal-pad"
          />

          <Text style={styles.infoText}>
            Fecha de ingreso automática ({hoyLocalISO()}). El precio unitario se guarda con su moneda ({moneda}) para costeo exacto.
          </Text>

          <Button
            title={saving ? "Guardando Lote..." : "Confirmar y Guardar Lote"}
            variant="primary"
            onPress={handleSubmit}
            disabled={saving}
            style={styles.confirmBtn}
          />
        </ScrollView>
      )}
    </SheetModal>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    content: { gap: spacing.base, paddingBottom: spacing.lg },
    selectorView: { gap: spacing.base, paddingBottom: spacing.md },
    selectorBackBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.base,
      paddingVertical: spacing.xs,
      minHeight: 44,
    },
    selectorBackText: { ...typography.labelBold, color: colors.primary, fontSize: 13 },
    row: { flexDirection: "row", gap: spacing.sm },
    half: { flex: 1 },
    fieldLabel: {
      ...typography.labelBold,
      color: colors.onSurface,
      marginBottom: spacing.xs,
    },
    selectorBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.md,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      backgroundColor: colors.surfaceContainerLow,
      marginBottom: spacing.xs,
    },
    selectorBtnLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      flexShrink: 1,
    },
    selectorBtnText: { ...typography.bodyMd, color: colors.onSurface },
    selectorBtnPlaceholder: { color: colors.onSurfaceVariant },
    currencyRow: {
      flexDirection: "row",
      gap: spacing.base,
      marginBottom: spacing.xs,
    },
    currencyChip: {
      flex: 1,
      minHeight: 44,
      borderRadius: borderRadius.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      backgroundColor: colors.surfaceContainerLow,
      alignItems: "center",
      justifyContent: "center",
    },
    currencyChipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    currencyChipText: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    currencyChipTextActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    selectorList: { maxHeight: 300 },
    selectorEmpty: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: "center",
      padding: spacing.md,
    },
    selectorItem: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      padding: spacing.sm,
      borderRadius: borderRadius.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      minHeight: 48,
    },
    selectorItemActive: { backgroundColor: colors.primaryContainer },
    selectorItemLeft: { flexShrink: 1, gap: 2 },
    selectorItemName: {
      ...typography.bodyMd,
      color: colors.onSurface,
    },
    selectorItemNameActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    selectorItemMeta: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
    },
    selectorItemMetaActive: {
      color: colors.onPrimaryContainer,
    },
    infoText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      marginTop: spacing.xs,
      marginBottom: spacing.md,
    },
    confirmBtn: { marginTop: spacing.xs },
  });
