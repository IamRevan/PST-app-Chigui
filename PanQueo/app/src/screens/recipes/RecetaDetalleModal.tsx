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
type ActiveTool = 'stock' | 'costo' | null;

export interface RecetaDetalleIngrediente {
  id_ingrediente?: number;
  nombre_ing?: string;
  unidad_medida?: string;
  cantidad_requerida?: number | string;
  Ingrediente?: {
    nombre_ing?: string;
    unidad_medida?: string;
  };
}

export interface RecetaDetalleData {
  id_receta?: number;
  nombre_receta?: string;
  rendimiento?: number | string;
  precio_sugerido?: number | string | null;
  instrucciones?: string | null;
  RecetaIngredientes?: RecetaDetalleIngrediente[];
  Ingredientes?: RecetaDetalleIngrediente[];
}

export interface RecetaDetalleModalProps {
  visible: boolean;
  onClose: () => void;
  recetaId: number | null;
  onOpenCalculadora?: (recetaId: number | null) => void;
}

export const RecetaDetalleModal = ({
  visible,
  onClose,
  recetaId,
  onOpenCalculadora,
}: RecetaDetalleModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [receta, setReceta] = useState<RecetaDetalleData | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [activeTool, setActiveTool] = useState<ActiveTool>(null);
  const [toolData, setToolData] = useState<any>(null);
  const [toolLoading, setToolLoading] = useState<boolean>(false);

  const { format, formatDual } = useCurrency();

  useEffect(() => {
    if (visible && recetaId) {
      loadReceta(recetaId);
      setActiveTool(null);
      setToolData(null);
    }
  }, [visible, recetaId]);

  const loadReceta = async (id: number) => {
    setLoading(true);
    try {
      const res = await apiClient.get(ENDPOINTS.RECETA_BY_ID(id));
      setReceta(res.data?.data || res.data);
    } catch (err) {
      console.warn('Error loading receta:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleVerificarStock = async () => {
    if (!recetaId) return;
    setActiveTool('stock');
    setToolLoading(true);
    try {
      const res = await apiClient.get(ENDPOINTS.RECETA_VERIFICAR_STOCK(recetaId));
      setToolData(res.data?.data || res.data);
    } catch (err: any) {
      setToolData({ error: err?.message || 'Error al verificar stock' });
    } finally {
      setToolLoading(false);
    }
  };

  const handleSimularCosto = async () => {
    if (!recetaId) return;
    setActiveTool('costo');
    setToolLoading(true);
    try {
      const res = await apiClient.get(ENDPOINTS.RECETA_SIMULAR_COSTO(recetaId));
      setToolData(res.data?.data || res.data);
    } catch (err: any) {
      setToolData({ error: err?.message || 'Error al simular costo' });
    } finally {
      setToolLoading(false);
    }
  };

  const ingredientes: RecetaDetalleIngrediente[] =
    receta?.RecetaIngredientes || receta?.Ingredientes || [];

  return (
    <SheetModal
      visible={visible}
      onClose={onClose}
      title={receta?.nombre_receta || 'Detalle de Producto'}
    >
      {loading ? (
        <View style={styles.centerBox}>
          <ActivityIndicator size="large" color={colors.primary} />
          <Text style={styles.loadingText}>Cargando receta...</Text>
        </View>
      ) : (
        <ScrollView style={styles.container} contentContainerStyle={styles.content}>
          <View style={styles.metaRow}>
            <View style={[styles.pill, { backgroundColor: colors.surfaceContainerLow, borderColor: colors.borderWarm }]}>
              <Text style={[styles.pillText, { color: colors.onSurfaceVariant }]}>
                {ingredientes.length} ingredientes
              </Text>
            </View>
            <View style={[styles.pill, { backgroundColor: colors.metricBg4, borderColor: colors.metricBorder4 }]}>
              <Text style={[styles.pillText, { color: colors.metricText4 }]}>
                {receta?.rendimiento || '1'} porción(es)
              </Text>
            </View>
            {receta?.precio_sugerido ? (
              <View style={[styles.pill, { backgroundColor: colors.metricBg1, borderColor: colors.metricBorder1 }]}>
                <Text style={[styles.pillText, { color: colors.metricText1 }]}>
                  Sugerido: {format(receta.precio_sugerido)}
                </Text>
              </View>
            ) : null}
          </View>

          {receta?.instrucciones ? (
            <View style={styles.section}>
              <Text style={styles.sectionTitle}>Instrucciones / Notas</Text>
              <View style={styles.notesBox}>
                <Text style={styles.descriptionText}>{receta.instrucciones}</Text>
              </View>
            </View>
          ) : null}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Ingredientes Requeridos</Text>
            {ingredientes.length === 0 ? (
              <Text style={styles.emptyText}>Sin ingredientes asociados.</Text>
            ) : (
              ingredientes.map((item, idx) => {
                const ingNombre =
                  item.Ingrediente?.nombre_ing ||
                  item.nombre_ing ||
                  `Ingrediente #${item.id_ingrediente}`;
                const unidad =
                  item.Ingrediente?.unidad_medida || item.unidad_medida || '';
                return (
                  <View key={idx} style={styles.ingredientRow}>
                    <View style={styles.ingLeft}>
                      <MaterialIcons name="bakery-dining" size={18} color={colors.primary} />
                      <Text style={styles.ingName}>{ingNombre}</Text>
                    </View>
                    <Text style={styles.ingQty}>
                      {parseFloat(String(item.cantidad_requerida || 0))} {unidad}
                    </Text>
                  </View>
                );
              })
            )}
          </View>

          <View style={styles.toolsRow}>
            <TouchableOpacity
              style={[styles.toolBtn, activeTool === 'stock' && styles.toolBtnSecondaryActive]}
              onPress={handleVerificarStock}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <MaterialIcons
                name="inventory"
                size={17}
                color={activeTool === 'stock' ? colors.onPrimary : colors.primary}
              />
              <Text
                style={[
                  styles.toolBtnText,
                  activeTool === 'stock' && styles.toolBtnSecondaryTextActive,
                ]}
              >
                Verificar Stock
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.toolBtn, styles.toolBtnPrimary, activeTool === 'costo' && styles.toolBtnPrimaryActive]}
              onPress={handleSimularCosto}
              activeOpacity={0.75}
              accessibilityRole="button"
            >
              <MaterialIcons
                name="calculate"
                size={17}
                color={colors.onPrimaryContainer}
              />
              <Text style={[styles.toolBtnText, styles.toolBtnPrimaryText]}>
                Simular Costo
              </Text>
            </TouchableOpacity>
          </View>

          {toolLoading && (
            <View style={styles.toolLoadingBox}>
              <ActivityIndicator size="small" color={colors.primary} />
              <Text style={styles.toolLoadingText}>Consultando inventario y costos...</Text>
            </View>
          )}

          {!toolLoading && activeTool === 'stock' && toolData && (
            <View style={styles.resultBox}>
              {toolData.error ? (
                <Text style={styles.errorText}>{toolData.error}</Text>
              ) : (
                <>
                  <View
                    style={[
                      styles.stockHeaderBanner,
                      toolData.suficiente ? styles.stockOk : styles.stockShortage,
                    ]}
                  >
                    <MaterialIcons
                      name={toolData.suficiente ? 'check-circle' : 'error'}
                      size={20}
                      color={toolData.suficiente ? colors.metricText4 : colors.metricText2}
                    />
                    <Text
                      style={[
                        styles.stockBannerText,
                        { color: toolData.suficiente ? colors.metricText4 : colors.metricText2 },
                      ]}
                    >
                      {toolData.suficiente
                        ? 'Stock suficiente para producir'
                        : 'Stock insuficiente'}
                    </Text>
                  </View>

                  {(toolData.detalles || []).map((d: any, i: number) => (
                    <View key={i} style={styles.stockItemRow}>
                      <Text style={styles.stockItemName}>
                        {d.ingrediente || d.nombre_ing || `Ingrediente #${d.id_ingrediente}`}
                      </Text>
                      <Text
                        style={[
                          styles.stockItemValues,
                          { color: d.suficiente ? colors.metricText4 : colors.metricText2 },
                        ]}
                      >
                        Req: {parseFloat(String(d.requerido ?? d.cantidad_requerida ?? 0))} · Disp: {parseFloat(String(d.disponible ?? 0))}
                      </Text>
                    </View>
                  ))}
                </>
              )}
            </View>
          )}

          {!toolLoading && activeTool === 'costo' && toolData && (
            <View style={styles.resultBox}>
              {toolData.error ? (
                <Text style={styles.errorText}>{toolData.error}</Text>
              ) : (
                <View style={styles.costGrid}>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>Costo de producción</Text>
                    <Text style={styles.costVal}>
                      {formatDual(toolData.costoProduccion?.USD || 0)}
                    </Text>
                  </View>
                  <View style={styles.costRow}>
                    <Text style={styles.costLabel}>Mínimo recomendado (20%)</Text>
                    <Text style={styles.costVal}>
                      {formatDual(toolData.precioMinimoRecomendado?.USD || 0)}
                    </Text>
                  </View>
                  <View style={[styles.costRow, styles.costRowHighlight]}>
                    <Text style={[styles.costLabel, styles.costLabelHighlight]}>
                      Recomendado (35%)
                    </Text>
                    <Text style={[styles.costVal, styles.costValHighlight]}>
                      {formatDual(toolData.precioSugerido?.USD || 0)}
                    </Text>
                  </View>
                  <Text style={styles.costFooterText}>
                    Basado en las compras de los lotes más recientes y tasa BCV vigente.
                  </Text>
                </View>
              )}
            </View>
          )}

          {onOpenCalculadora && (
            <Button
              title="Abrir en Calculadora de Precios"
              variant="outline"
              onPress={() => {
                onClose();
                onOpenCalculadora(recetaId);
              }}
              style={styles.calcOpenBtn}
            />
          )}
        </ScrollView>
      )}
    </SheetModal>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { maxHeight: 520 },
    content: { paddingBottom: spacing.lg, gap: spacing.md },
    centerBox: { padding: spacing.xl, alignItems: 'center', gap: spacing.sm },
    loadingText: { ...typography.bodySm, color: colors.onSurfaceVariant },
    metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base },
    pill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
      borderWidth: 1,
    },
    pillText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      fontSize: 11,
    },
    section: { gap: spacing.base },
    sectionTitle: {
      ...typography.labelBold,
      fontSize: 12,
      color: colors.primary,
      textTransform: 'uppercase',
    },
    notesBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      padding: spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    descriptionText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      lineHeight: 20,
    },
    ingredientRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 10,
      paddingHorizontal: 12,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    ingLeft: { flexDirection: 'row', alignItems: 'center', gap: spacing.base, flex: 1 },
    ingName: { ...typography.bodySm, fontFamily: fonts.interSemiBold, color: colors.onSurface },
    ingQty: { ...typography.labelBold, ...tabularNums, color: colors.primary, fontSize: 13 },
    emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant },
    toolsRow: { flexDirection: 'row', gap: spacing.base, marginTop: spacing.xs },
    toolBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    toolBtnSecondaryActive: {
      backgroundColor: colors.primary,
      borderColor: colors.primary,
    },
    toolBtnPrimary: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    toolBtnPrimaryActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primary,
    },
    toolBtnText: { ...typography.buttonText, fontSize: 13, color: colors.primary },
    toolBtnSecondaryTextActive: { color: colors.onPrimary },
    toolBtnPrimaryText: { color: colors.onPrimaryContainer },
    toolLoadingBox: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: spacing.base,
      padding: spacing.md,
    },
    toolLoadingText: { ...typography.metadata, color: colors.onSurfaceVariant },
    resultBox: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.xs,
    },
    stockHeaderBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      padding: 10,
      borderRadius: borderRadius.lg,
      marginBottom: spacing.xs,
    },
    stockOk: { backgroundColor: colors.metricBg4 },
    stockShortage: { backgroundColor: colors.metricBg2 },
    stockBannerText: { ...typography.labelBold, fontSize: 13 },
    stockItemRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      gap: spacing.base,
    },
    stockItemName: { ...typography.bodySm, color: colors.onSurface, flex: 1 },
    stockItemValues: {
      ...typography.labelCaption,
      ...tabularNums,
      fontSize: 12,
      fontFamily: fonts.interSemiBold,
    },
    costGrid: { gap: spacing.base },
    costRow: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
      gap: spacing.base,
    },
    costRowHighlight: {
      backgroundColor: colors.metricBg1,
      paddingHorizontal: 10,
      borderRadius: borderRadius.lg,
      borderBottomWidth: 0,
    },
    costLabel: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 12, flex: 1 },
    costLabelHighlight: { fontFamily: fonts.interBold, color: colors.onSurface },
    costVal: { ...typography.labelBold, ...tabularNums, color: colors.onSurface, fontSize: 13 },
    costValHighlight: { color: colors.metricText1, fontFamily: fonts.interBold },
    costFooterText: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      marginTop: 4,
    },
    errorText: { ...typography.bodySm, color: colors.error, textAlign: 'center' },
    calcOpenBtn: { marginTop: spacing.xs },
  });
