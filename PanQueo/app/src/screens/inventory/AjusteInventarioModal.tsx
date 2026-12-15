import { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Alert } from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Button, Input, ErrorMessage } from "../../components/ui";
import { SheetModal } from "../../components/ui/Modal";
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

  const fixedLote = lote || initialLote;
  const [selectedLote, setSelectedLote] = useState<LoteAjusteItem | null>(fixedLote);
  const [nuevaCant, setNuevaCant] = useState<string>("");
  const [motivo, setMotivo] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState<boolean>(false);
  const ajusteInventarioMutation = useAjusteInventarioMutation();

  const activeLote = fixedLote || selectedLote;

  useEffect(() => {
    if (!visible) return;
    setError(null);
    if (fixedLote) {
      setSelectedLote(fixedLote);
      setNuevaCant(String(fixedLote.cantidad_actual ?? ""));
      return;
    }
    const lista = Array.isArray(lotes) ? lotes : [];
    const primeroActivo =
      lista.find((l) => parseFloat(String(l.cantidad_actual || 0)) > 0) || lista[0] || null;
    setSelectedLote(primeroActivo);
    setNuevaCant(primeroActivo ? String(primeroActivo.cantidad_actual ?? "") : "");
  }, [visible, fixedLote, lotes]);

  const handleSelectLote = (item: LoteAjusteItem) => {
    setSelectedLote(item);
    setNuevaCant(String(item.cantidad_actual ?? ""));
    setError(null);
  };

  const handleSubmit = async () => {
    if (!activeLote) {
      setError("No hay lotes disponibles para ajustar en este ingrediente.");
      return;
    }
    const cantNum = parseFloat(nuevaCant);
    if (!Number.isFinite(cantNum) || cantNum < 0) {
      setError("Ingresa una cantidad válida mayor o igual a 0.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      const payload = {
        id_lote: activeLote.id_lote || activeLote.id,
        nueva_cantidad: cantNum,
        motivo: motivo.trim() || "Ajuste manual de inventario",
      };
      const res: any = await ajusteInventarioMutation.mutateAsync(payload);
      const anomalia = res?.data?.data?.anomalia;
      if (anomalia) {
        Alert.alert("Aviso de Desviación", anomalia.mensaje);
      }
      onSuccess?.({
        nombre: ingrediente?.nombre_ing || "Ingrediente",
        unidad: ingrediente?.unidad_medida || "",
        cantidad: cantNum,
        tipo: "ajuste",
        motivo: motivo.trim() || "Ajuste manual de inventario",
      });
      setNuevaCant("");
      setMotivo("");
      onClose();
    } catch (err: any) {
      setError(err?.message || "Error al registrar el ajuste de inventario");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title="Ajuste de Inventario Físico"
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.content}
      >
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
              <MaterialIcons name="inventory" size={18} color={colors.metricText1} />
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

        <Input
          label="Nueva Cantidad Física en Existencia"
          value={nuevaCant}
          onChangeText={(v: string) => {
            setNuevaCant(v);
            setError(null);
          }}
          keyboardType="decimal-pad"
          placeholder="0.00"
        />

        <Input
          label="Motivo o Justificación del Ajuste"
          value={motivo}
          onChangeText={setMotivo}
          placeholder="Ej: Merma por rotura, vencimiento o conteo físico"
        />

        <Button
          title={saving ? "Guardando Ajuste..." : "Confirmar Ajuste de Stock"}
          variant="primary"
          onPress={handleSubmit}
          disabled={saving || !activeLote}
          style={styles.submitBtn}
        />
      </ScrollView>
    </SheetModal>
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
