import { useState, useEffect, useMemo } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { SheetModal } from '../../components/ui/Modal';
import { Button } from '../../components/ui';
import { fonts, typography, spacing, borderRadius, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';
import { useCurrency } from '../../lib/currency';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export interface RecetaCalculadoraOption {
  id_receta: number;
  nombre_receta: string;
}

export interface CostoSimuladoResponse {
  costoProduccion?: { USD?: number | string };
  precioMinimoRecomendado?: { USD?: number | string };
  precioSugerido?: { USD?: number | string };
}

export interface CalculadoraModalProps {
  visible: boolean;
  onClose: () => void;
  initialRecetaId?: number | null;
}

const MARGIN_PRESETS: number[] = [15, 20, 25, 30, 35, 40, 50, 60, 75, 100];

export const CalculadoraModal = ({
  visible,
  onClose,
  initialRecetaId = null,
}: CalculadoraModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [recetas, setRecetas] = useState<RecetaCalculadoraOption[]>([]);
  const [selectedRecetaId, setSelectedRecetaId] = useState<number | null>(initialRecetaId);
  const [qty, setQty] = useState<number>(1);
  const [margin, setMargin] = useState<number>(35);
  const [costoData, setCostoData] = useState<CostoSimuladoResponse | null>(null);
  const [loadingRecetas, setLoadingRecetas] = useState<boolean>(false);
  const [loadingCosto, setLoadingCosto] = useState<boolean>(false);
  const [showSelector, setShowSelector] = useState<boolean>(false);

  const { formatDual, tasaTrabajo, monedaTrabajo } = useCurrency();

  useEffect(() => {
    if (visible) {
      loadRecetas();
    }
  }, [visible]);

  useEffect(() => {
    if (initialRecetaId) {
      setSelectedRecetaId(initialRecetaId);
    }
  }, [initialRecetaId]);

  useEffect(() => {
    if (selectedRecetaId) {
      loadCosto(selectedRecetaId);
    }
  }, [selectedRecetaId]);

  const loadRecetas = async () => {
    setLoadingRecetas(true);
    try {
      const res = await apiClient.get(ENDPOINTS.RECETAS);
      const data = res.data?.data || res.data;
      const list: RecetaCalculadoraOption[] = Array.isArray(data) ? data : (data?.recetas || []);
      setRecetas(list);
      if (!selectedRecetaId && list.length > 0) {
        setSelectedRecetaId(list[0].id_receta);
      }
    } catch (err) {
      console.warn('Error loading recetas para calculadora:', err);
    } finally {
      setLoadingRecetas(false);
    }
  };

  const loadCosto = async (id: number) => {
    setLoadingCosto(true);
    try {
      const res = await apiClient.get(ENDPOINTS.RECETA_SIMULAR_COSTO(id));
      setCostoData(res.data?.data || res.data);
    } catch {
      setCostoData(null);
    } finally {
      setLoadingCosto(false);
    }
  };

  const selectedReceta = recetas.find(
    (r) => String(r.id_receta) === String(selectedRecetaId),
  );

  const costoU = parseFloat(String(costoData?.costoProduccion?.USD || 0));
  const factorMargen = 1 + margin / 100;
  const precioU = costoU * factorMargen;
  const precioMinU = parseFloat(String(costoData?.precioMinimoRecomendado?.USD || precioU));
  const precioSugU = parseFloat(String(costoData?.precioSugerido?.USD || precioU));
  const ingresoTotal = precioU * qty;
  const gananciaPorcion = precioU - costoU;

  return (
    <SheetModal visible={visible} onClose={onClose} title="Calculadora de Precios">
      {loadingRecetas ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Cargando catálogo...</Text>
        </View>
      ) : (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
          <Text style={styles.fieldLabel}>Producto / Receta</Text>
          <TouchableOpacity
            style={styles.recetaSelector}
            onPress={() => setShowSelector(!showSelector)}
            activeOpacity={0.75}
            accessibilityRole="button"
          >
            <View style={styles.recetaSelectorLeft}>
              <MaterialIcons name="cake" size={20} color={colors.primary} />
              <Text style={styles.recetaSelectorText} numberOfLines={1}>
                {selectedReceta?.nombre_receta || 'Selecciona una receta'}
              </Text>
            </View>
            <MaterialIcons
              name={showSelector ? 'expand-less' : 'expand-more'}
              size={22}
              color={colors.outline}
            />
          </TouchableOpacity>

          {showSelector && (
            <View style={styles.dropdownList}>
              {recetas.map((r) => {
                const active = r.id_receta === selectedRecetaId;
                return (
                  <TouchableOpacity
                    key={r.id_receta}
                    style={[
                      styles.dropdownItem,
                      active && styles.dropdownItemActive,
                    ]}
                    onPress={() => {
                      setSelectedRecetaId(r.id_receta);
                      setShowSelector(false);
                      setQty(1);
                    }}
                  >
                    <Text
                      style={[
                        styles.dropdownItemText,
                        active && styles.dropdownItemTextActive,
                      ]}
                    >
                      {r.nombre_receta}
                    </Text>
                    {active && (
                      <MaterialIcons name="check" size={18} color={colors.primary} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Stepper de Cantidad */}
          <View style={styles.stepperContainer}>
            <View style={styles.stepperInfo}>
              <Text style={styles.stepperLabel}>Cantidad a producir</Text>
              <Text style={styles.stepperSub}>Porciones o unidades</Text>
            </View>
            <View style={styles.stepperControls}>
              <TouchableOpacity
                style={styles.stepperBtn}
                onPress={() => setQty(Math.max(1, qty - 1))}
                accessibilityRole="button"
                accessibilityLabel="Disminuir cantidad"
              >
                <MaterialIcons name="remove" size={20} color={colors.onSurface} />
              </TouchableOpacity>
              <Text style={styles.stepperValue}>{qty}</Text>
              <TouchableOpacity
                style={[styles.stepperBtn, styles.stepperBtnPlus]}
                onPress={() => setQty(Math.min(999, qty + 1))}
                accessibilityRole="button"
                accessibilityLabel="Aumentar cantidad"
              >
                <MaterialIcons name="add" size={20} color={colors.onPrimaryContainer} />
              </TouchableOpacity>
            </View>
          </View>

          {/* Margen de Ganancia interactivo */}
          <View style={styles.marginContainer}>
            <View style={styles.marginHeader}>
              <Text style={styles.marginLabel}>Margen de ganancia</Text>
              <View style={styles.marginControls}>
                <TouchableOpacity
                  style={styles.marginStepBtn}
                  onPress={() => setMargin((m) => Math.max(0, m - 5))}
                  accessibilityRole="button"
                  accessibilityLabel="Reducir margen 5 por ciento"
                >
                  <MaterialIcons name="remove" size={16} color={colors.onSurface} />
                </TouchableOpacity>
                <View style={styles.marginActiveBadge}>
                  <Text style={styles.marginActiveText}>{margin}%</Text>
                </View>
                <TouchableOpacity
                  style={styles.marginStepBtn}
                  onPress={() => setMargin((m) => Math.min(100, m + 5))}
                  accessibilityRole="button"
                  accessibilityLabel="Aumentar margen 5 por ciento"
                >
                  <MaterialIcons name="add" size={16} color={colors.onSurface} />
                </TouchableOpacity>
              </View>
            </View>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.marginScroll}
            >
              {MARGIN_PRESETS.map((m) => {
                const active = margin === m;
                return (
                  <TouchableOpacity
                    key={m}
                    style={[styles.marginPill, active && styles.marginPillActive]}
                    onPress={() => setMargin(m)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                  >
                    <Text
                      style={[
                        styles.marginPillText,
                        active && styles.marginPillTextActive,
                      ]}
                    >
                      {m}%
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {loadingCosto ? (
            <View style={styles.centerBox}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.loadingText}>Calculando precios con lotes recientes...</Text>
            </View>
          ) : !costoData?.costoProduccion ? (
            <View style={styles.emptyBox}>
              <MaterialIcons name="info" size={24} color={colors.outline} />
              <Text style={styles.emptyBoxText}>
                Esta receta no tiene lotes con precio de compra todavía. Registra lotes en Inventario para simular el costo.
              </Text>
            </View>
          ) : (
            <View style={styles.cardResult}>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Costo por porción</Text>
                <Text style={styles.resultValue}>{formatDual(costoU)}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>
                  Costo de producir {qty} {qty === 1 ? 'porción' : 'porciones'}
                </Text>
                <Text style={styles.resultValue}>{formatDual(costoU * qty)}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Precio mínimo sugerido (20%)</Text>
                <Text style={styles.resultValue}>{formatDual(precioMinU)}</Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Precio recomendado (35%)</Text>
                <Text style={styles.resultValue}>{formatDual(precioSugU)}</Text>
              </View>
              <View style={[styles.resultRow, styles.resultRowHighlight]}>
                <Text style={[styles.resultLabel, styles.resultLabelHighlight]}>
                  Tu precio con margen {margin}%
                </Text>
                <Text style={[styles.resultValue, styles.resultValueHighlight]}>
                  {formatDual(precioU)}
                </Text>
              </View>
              <View style={[styles.resultRow, styles.resultRowHighlight]}>
                <Text style={[styles.resultLabel, styles.resultLabelHighlight]}>
                  Ingreso total ({qty} uds.)
                </Text>
                <Text style={[styles.resultValue, styles.resultValueHighlight]}>
                  {formatDual(ingresoTotal)}
                </Text>
              </View>
              <View style={styles.resultRow}>
                <Text style={styles.resultLabel}>Ganancia estimada por porción</Text>
                <Text style={[styles.resultValue, { color: colors.tertiary }]}>
                  {formatDual(gananciaPorcion)}
                </Text>
              </View>

              <Text style={styles.footerCaption}>
                Basado en precios de lotes recientes. Tasa BCV:{' '}
                {tasaTrabajo
                  ? `${Number(tasaTrabajo).toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} Bs/${monedaTrabajo}`
                  : '—'}
              </Text>
            </View>
          )}

          <Button
            title="Cerrar Calculadora"
            variant="primary"
            onPress={onClose}
            style={styles.closeBtn}
          />
        </ScrollView>
      )}
    </SheetModal>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { maxHeight: 560 },
    content: { paddingBottom: spacing.xl, gap: spacing.sm },
    centerBox: { padding: spacing.xl, alignItems: 'center', gap: spacing.base },
    loadingText: { ...typography.bodySm, color: colors.onSurfaceVariant },
    fieldLabel: {
      ...typography.labelBold,
      fontSize: 12,
      color: colors.onSurfaceVariant,
      textTransform: 'uppercase',
    },
    recetaSelector: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 48,
    },
    recetaSelectorLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, flex: 1 },
    recetaSelectorText: { ...typography.bodyMd, fontFamily: fonts.interSemiBold, color: colors.onSurface, flex: 1 },
    dropdownList: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      maxHeight: 180,
      marginTop: 2,
    },
    dropdownItem: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      minHeight: 44,
      paddingVertical: 10,
      paddingHorizontal: spacing.md,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    dropdownItemActive: { backgroundColor: colors.metricBg1 },
    dropdownItemText: { ...typography.bodySm, color: colors.onSurface },
    dropdownItemTextActive: { fontFamily: fonts.interBold, color: colors.primary },
    stepperContainer: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
    },
    stepperInfo: { flex: 1 },
    stepperLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 13 },
    stepperSub: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    stepperControls: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    stepperBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerHighest,
      justifyContent: 'center',
      alignItems: 'center',
    },
    stepperBtnPlus: { backgroundColor: colors.primaryContainer },
    stepperValue: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.onSurface,
      minWidth: 34,
      textAlign: 'center',
      fontSize: 18,
    },
    marginContainer: {
      gap: spacing.base,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
    },
    marginHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    marginLabel: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      fontSize: 12,
      textTransform: 'uppercase',
    },
    marginControls: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    marginStepBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.md,
      backgroundColor: colors.surfaceContainerHighest,
      justifyContent: 'center',
      alignItems: 'center',
    },
    marginActiveBadge: {
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
    },
    marginActiveText: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.metricText1,
      fontSize: 13,
    },
    marginScroll: { flexDirection: 'row', gap: spacing.base, paddingVertical: 2 },
    marginPill: {
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    marginPillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    marginPillText: {
      ...typography.labelCaption,
      ...tabularNums,
      color: colors.onSurface,
      fontFamily: fonts.interSemiBold,
    },
    marginPillTextActive: {
      color: colors.onPrimaryContainer,
      fontFamily: fonts.interBold,
    },
    emptyBox: {
      padding: spacing.lg,
      alignItems: 'center',
      gap: spacing.base,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    emptyBoxText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    cardResult: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.xs,
    },
    resultRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      gap: spacing.base,
    },
    resultRowHighlight: {
      backgroundColor: colors.metricBg1,
      paddingHorizontal: 10,
      borderRadius: borderRadius.lg,
      borderBottomWidth: 0,
    },
    resultLabel: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12, flex: 1 },
    resultLabelHighlight: { fontFamily: fonts.interBold, color: colors.onSurface },
    resultValue: { ...typography.labelBold, ...tabularNums, color: colors.onSurface, fontSize: 13 },
    resultValueHighlight: { color: colors.metricText1, fontFamily: fonts.interBold },
    footerCaption: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      marginTop: 6,
      textAlign: 'center',
    },
    closeBtn: { marginTop: spacing.xs },
  });
