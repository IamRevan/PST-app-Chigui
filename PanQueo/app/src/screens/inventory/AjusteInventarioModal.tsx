import { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from "react-native";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ajusteStockSchema, type AjusteStockInput } from "@panqueo/shared";
import { Boxes } from "lucide-react-native";
import { Button, ErrorMessage, FormInput, Icon, Sheet, useToast } from "../../components/ui";
import { fonts, typography, spacing, borderRadius, tabularNums } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useAjusteInventarioMutation } from "../../lib/hooks/useInventario";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface IngredienteResumen {
  id_ingrediente?: number;
  nombre_ing?: string;
  unidad_medida?: string;
}

export interface LoteAjusteItem {
  id_lote?: number;
  id?: number;
  cantidad_actual?: number | string;
  fecha_venc?: string;
}

export interface AjusteSuccessData {
  nombre: string;
  unidad: string;
  cantidad: number;
  tipo: string;
  motivo: string;
}

export interface AjusteInventarioModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (data: AjusteSuccessData) => void;
  initialLote?: LoteAjusteItem | null;
  lote?: LoteAjusteItem | null;
  lotes?: LoteAjusteItem[];
  ingrediente?: IngredienteResumen | null;
}

export const AjusteInventarioModal = ({
  visible,
  onClose,
  onSuccess,
  initialLote = null,
  lote = null,
  lotes = [],
  ingrediente = null,
}: AjusteInventarioModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const fixedLote = lote || initialLote;
  const [selectedLote, setSelectedLote] = useState<LoteAjusteItem | null>(fixedLote);
  const [error, setError] = useState<string | null>(null);
  const ajusteInventarioMutation = useAjusteInventarioMutation();

  const activeLote = fixedLote || selectedLote;

  const {
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<AjusteStockInput>({
    resolver: zodResolver(ajusteStockSchema) as Resolver<AjusteStockInput>,
    defaultValues: {
      id_lote: fixedLote?.id_lote || fixedLote?.id || 0,
      nueva_cantidad: fixedLote?.cantidad_actual != null ? Number(fixedLote.cantidad_actual) : 0,
      motivo: "",
    },
  });

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (fixedLote) {
      setSelectedLote(fixedLote);
      reset({
        id_lote: fixedLote.id_lote || fixedLote.id || 0,
        nueva_cantidad: Number(fixedLote.cantidad_actual ?? 0),
        motivo: "",
      });
      return;
    }
    const lista = Array.isArray(lotes) ? lotes : [];
    const primeroActivo =
      lista.find((l) => parseFloat(String(l.cantidad_actual || 0)) > 0) || lista[0] || null;
    setSelectedLote(primeroActivo);
    reset({
      id_lote: primeroActivo ? (primeroActivo.id_lote || primeroActivo.id || 0) : 0,
      nueva_cantidad: primeroActivo ? Number(primeroActivo.cantidad_actual ?? 0) : 0,
      motivo: "",
    });
  }, [visible, fixedLote, lotes, reset]);

  const handleSelectLote = (item: LoteAjusteItem) => {
    setSelectedLote(item);
    setValue("id_lote", item.id_lote || item.id || 0);
    setValue("nueva_cantidad", Number(item.cantidad_actual ?? 0));
    setError(null);
  };

  const onSubmit = handleSubmit(async (data) => {
    if (!activeLote) {
      setError("No hay lotes disponibles para ajustar en este ingrediente.");
      return;
    }

    setError(null);
    try {
      const motivoFinal = data.motivo?.trim() || "Ajuste manual de inventario";
      const payload = {
        id_lote: activeLote.id_lote || activeLote.id,
        nueva_cantidad: Number(data.nueva_cantidad),
        motivo: motivoFinal,
      };
      const res: any = await ajusteInventarioMutation.mutateAsync(payload);
      const anomalia = res?.data?.data?.anomalia;
      if (anomalia) {
        showToast(anomalia.mensaje, "info");
      } else {
        showToast("Ajuste de inventario registrado.", "success");
      }
      onSuccess?.({
        nombre: ingrediente?.nombre_ing || "Ingrediente",
        unidad: ingrediente?.unidad_medida || "",
        cantidad: Number(data.nueva_cantidad),
        tipo: "ajuste",
        motivo: motivoFinal,
      });
      reset();
      onClose();
    } catch (err: any) {
      const msg = err?.message || "Error al registrar el ajuste de inventario";
      setError(msg);
      showToast(msg, "error");
    }
  });

  return (
    <Sheet
      visible={visible}
      onClose={onClose}
      title="Ajuste de Inventario Físico"
      scrollable
    >
      <View style={styles.content}>
        <ErrorMessage message={error} />

        {!fixedLote && Array.isArray(lotes) && lotes.length > 0 && (
          <View style={styles.selectorWrap}>
            <Text style={styles.selectorTitle}>Selecciona el lote a ajustar</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.loteChipsRow}
            >
              {lotes.map((item) => {
                const isActive =
                  activeLote &&
                  (activeLote.id_lote || activeLote.id) === (item.id_lote || item.id);
                return (
                  <TouchableOpacity
                    key={item.id_lote || item.id}
                    style={[styles.loteChip, isActive && styles.loteChipActive]}
                    onPress={() => handleSelectLote(item)}
                    activeOpacity={0.7}
                    accessibilityRole="button"
                    accessibilityState={{ selected: Boolean(isActive) }}
                  >
                    <Text style={[styles.loteChipId, isActive && styles.loteChipIdActive]}>
                      Lote #{item.id_lote || item.id}
                    </Text>
                    <Text style={[styles.loteChipMeta, isActive && styles.loteChipIdActive]}>
                      {parseFloat(String(item.cantidad_actual || 0))} {ingrediente?.unidad_medida || "uds"} ·{" "}
                      {String(item.fecha_venc || "").slice(0, 10)}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>
        )}

        {activeLote ? (
          <View style={styles.loteInfo}>
            <View style={styles.loteTitleRow}>
              <Icon icon={Boxes} size={18} color={colors.metricText1} />
              <Text style={styles.loteTitle}>
                Lote #{activeLote.id_lote || activeLote.id}{" "}
                {ingrediente?.nombre_ing ? `· ${ingrediente.nombre_ing}` : ""}
              </Text>
            </View>
            <Text style={styles.loteSubtitle}>
              Stock registrado en sistema: {activeLote.cantidad_actual}{" "}
              {ingrediente?.unidad_medida || "uds"}
            </Text>
          </View>
        ) : (
          <Text style={styles.noLoteWarning}>
            Este ingrediente aún no tiene lotes registrados para ajustar.
          </Text>
        )}

        <FormInput
          control={control}
          name="nueva_cantidad"
          label="Nueva Cantidad Física en Existencia"
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <FormInput
          control={control}
          name="motivo"
          label="Motivo o Justificación del Ajuste"
          placeholder="Ej: Merma por rotura, vencimiento o conteo físico"
        />

        <Button
          title={isSubmitting ? "Guardando Ajuste..." : "Confirmar Ajuste de Stock"}
          variant="primary"
          onPress={onSubmit}
          loading={isSubmitting}
          disabled={isSubmitting || !activeLote}
          style={styles.submitBtn}
        />
      </View>
    </Sheet>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    content: { paddingBottom: spacing.lg, gap: spacing.base },
    selectorWrap: { gap: spacing.base },
    selectorTitle: { ...typography.labelBold, color: colors.onSurface, fontSize: 12 },
    loteChipsRow: { gap: spacing.base, paddingVertical: 2 },
    loteChip: {
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      minHeight: 44,
      justifyContent: "center",
    },
    loteChipActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    loteChipId: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 12,
    },
    loteChipMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    loteChipIdActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    loteInfo: {
      backgroundColor: colors.metricBg1,
      padding: spacing.md,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      gap: 4,
    },
    loteTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.base },
    loteTitle: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.metricText1,
      fontSize: 13,
    },
    loteSubtitle: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    noLoteWarning: { ...typography.bodySm, color: colors.error },
    submitBtn: { marginTop: spacing.xs },
  });
