import { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { loteCreateSchema, type LoteCreateInput } from "@panqueo/shared";
import { ArrowLeft, CheckCircle2, Boxes, ChevronDown } from "lucide-react-native";
import { Button, Input, ErrorMessage, FormInput, Icon, Sheet, useToast } from "../../components/ui";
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
  const { showToast } = useToast();

  const [ingSearch, setIngSearch] = useState<string>("");
  const [showSelector, setShowSelector] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const registrarLoteMutation = useRegistrarLoteMutation();

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<LoteCreateInput>({
    resolver: zodResolver(loteCreateSchema) as Resolver<LoteCreateInput>,
    defaultValues: {
      id_ingrediente: Number(initialIngredienteId) || 0,
      cantidad_actual: undefined as unknown as number,
      fecha_ingreso: hoyLocalISO(),
      fecha_venc: "",
      precio_compra_unitario: null,
      moneda: "USD",
    },
  });

  const ingredienteId = watch("id_ingrediente");
  const moneda = (watch("moneda") || "USD") as MonedaCompra;

  useEffect(() => {
    if (visible) {
      reset({
        id_ingrediente: Number(initialIngredienteId) || 0,
        cantidad_actual: undefined as unknown as number,
        fecha_ingreso: hoyLocalISO(),
        fecha_venc: "",
        precio_compra_unitario: null,
        moneda: "USD",
      });
      setShowSelector(false);
      setIngSearch("");
      setError(null);
    }
  }, [visible, initialIngredienteId, reset]);

  const ingredienteActual = ingredientes.find(
    (i) => String(i.id_ingrediente) === String(ingredienteId),
  );

  const ingredientesFiltrados = ingredientes.filter((i) => {
    if (!ingSearch.trim()) return true;
    return (i.nombre_ing || "").toLowerCase().includes(ingSearch.toLowerCase());
  });

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      const cantNum = Number(data.cantidad_actual);
      const payload: {
        id_ingrediente: number;
        cantidad_actual: number;
        cantidad_inicial: number;
        fecha_ingreso: string;
        fecha_venc: string;
        moneda: MonedaCompra;
        precio_compra_unitario?: number;
      } = {
        id_ingrediente: Number(data.id_ingrediente),
        cantidad_actual: cantNum,
        cantidad_inicial: cantNum,
        fecha_ingreso: data.fecha_ingreso || hoyLocalISO(),
        fecha_venc: data.fecha_venc.trim(),
        moneda: (data.moneda as MonedaCompra) || "USD",
      };
      if (data.precio_compra_unitario != null && Number.isFinite(Number(data.precio_compra_unitario))) {
        payload.precio_compra_unitario = Number(data.precio_compra_unitario);
      }
      await registrarLoteMutation.mutateAsync(payload);
      showToast("Lote registrado con éxito.", "success");
      onSuccess?.({
        nombre: ingredienteActual?.nombre_ing || "Ingrediente",
        unidad: ingredienteActual?.unidad_medida || "",
        cantidad: cantNum,
        tipo: "entrada",
      });
      reset();
      onClose();
    } catch (err: any) {
      const msg = err?.message || "Error al guardar el lote";
      setError(msg);
      showToast(msg, "error");
    }
  });

  return (
    <Sheet
      visible={visible}
      onClose={() => {
        if (showSelector) {
          setShowSelector(false);
        } else {
          onClose();
        }
      }}
      title={showSelector ? "Seleccionar Ingrediente" : "Registrar Nuevo Lote"}
      scrollable={!showSelector}
    >
      {showSelector ? (
        <View style={styles.selectorView}>
          <TouchableOpacity
            style={styles.selectorBackBtn}
            onPress={() => setShowSelector(false)}
            accessibilityRole="button"
            accessibilityLabel="Volver al formulario de lote"
          >
            <Icon icon={ArrowLeft} size={18} color={colors.primary} />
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
                    setValue("id_ingrediente", i.id_ingrediente, { shouldValidate: true });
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
                    <Icon icon={CheckCircle2} size={20} color={colors.onPrimaryContainer} />
                  )}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      ) : (
        <View style={styles.content}>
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
              <Icon icon={Boxes} size={18} color={colors.onSurfaceVariant} />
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
            <Icon icon={ChevronDown} size={20} color={colors.onSurfaceVariant} />
          </TouchableOpacity>

          <View style={styles.row}>
            <View style={styles.half}>
              <FormInput
                control={control}
                name="cantidad_actual"
                label="Cantidad"
                placeholder="Ej: 10"
                keyboardType="decimal-pad"
              />
            </View>
            <View style={styles.half}>
              <FormInput
                control={control}
                name="fecha_venc"
                label="Vencimiento"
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
                  onPress={() => setValue("moneda", m.key)}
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

          <FormInput
            control={control}
            name="precio_compra_unitario"
            label={`Precio de compra (${moneda}, opcional)`}
            placeholder="0.00"
            keyboardType="decimal-pad"
          />

          <Text style={styles.infoText}>
            Fecha de ingreso automática ({hoyLocalISO()}). El precio unitario se guarda con su moneda ({moneda}) para costeo exacto.
          </Text>

          <Button
            title={isSubmitting ? "Guardando Lote..." : "Confirmar y Guardar Lote"}
            variant="primary"
            onPress={onSubmit}
            loading={isSubmitting}
            disabled={isSubmitting}
            style={styles.confirmBtn}
          />
        </View>
      )}
    </Sheet>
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
