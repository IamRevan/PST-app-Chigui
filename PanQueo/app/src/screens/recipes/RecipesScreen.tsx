import { useState, useCallback, useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import {
  ArrowLeft,
  Calculator,
  CakeSlice,
  ChevronRight,
  Eye,
  Edit3,
  Trash2,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Button, Icon, PressableScale, FadeInView, SkeletonBox, useToast } from '../../components/ui';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  tabularNums,
} from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useRecetas } from '../../lib/hooks/useRecetas';
import { useCurrency } from '../../lib/currency';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';
import { RecetaDetalleModal } from './RecetaDetalleModal';
import { CalculadoraModal } from './CalculadoraModal';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export interface RecetaCatalogoItem {
  id_receta: number;
  nombre_receta: string;
  instrucciones?: string | null;
  descripcion?: string | null;
  rendimiento?: number | string;
  precio_sugerido?: number | string | null;
  RecetaIngredientes?: Array<any>;
  Ingredientes?: Array<any>;
}

export const RecipesScreen = () => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const navigation = useNavigation<any>();
  const { data: rawRecetas, loading, refetch } = useRecetas();
  const { format } = useCurrency();
  const recetas: RecetaCatalogoItem[] = Array.isArray(rawRecetas)
    ? rawRecetas
    : (rawRecetas?.recetas || []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const [selectedRecetaId, setSelectedRecetaId] = useState<number | null>(null);
  const [showDetalle, setShowDetalle] = useState<boolean>(false);
  const [showCalculadora, setShowCalculadora] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const handleOpenReceta = (id: number) => {
    setSelectedRecetaId(id);
    setShowDetalle(true);
  };

  const handleOpenCalculadora = (id: number | null = null) => {
    setSelectedRecetaId(id);
    setShowCalculadora(true);
  };

  const editarProducto = (receta: RecetaCatalogoItem) => {
    navigation.navigate('NuevaReceta', { receta });
  };

  const eliminarProducto = (receta: RecetaCatalogoItem) => {
    Alert.alert(
      'Eliminar producto',
      `¿Eliminar "${receta.nombre_receta}"? Esta acción no se puede deshacer.`,
      [
        { text: 'Cancelar', style: 'cancel' },
        {
          text: 'Eliminar',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete(ENDPOINTS.RECETA_BY_ID(receta.id_receta));
              showToast('Producto eliminado.', 'success');
              refetch();
            } catch (err: any) {
              showToast(err?.message || 'No se pudo eliminar el producto', 'error');
            }
          },
        },
      ],
    );
  };

  return (
    <ScreenWrapper>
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
          <View style={styles.headerTitleRow}>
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
              <Text style={styles.title}>Productos</Text>
              <Text style={styles.subtitle}>Catálogo de productos, insumos y costos</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <PressableScale
              style={styles.calcBtn}
              onPress={() => handleOpenCalculadora(null)}
              accessibilityRole="button"
              accessibilityLabel="Abrir calculadora de precios"
            >
              <Icon icon={Calculator} size={18} color={colors.metricText1} />
              <Text style={styles.calcBtnText}>Calculadora</Text>
            </PressableScale>
            <Button
              title="+ Producto"
              variant="primary"
              onPress={() => navigation.navigate('NuevaReceta')}
            />
          </View>
        </View>

        {loading && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={148} radius={borderRadius.xl} />
            <SkeletonBox height={148} radius={borderRadius.xl} />
            <SkeletonBox height={148} radius={borderRadius.xl} />
          </View>
        )}

        {!loading && recetas.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <Icon icon={CakeSlice} size={48} color={colors.outline} />
            <Text style={styles.emptyTitle}>Catálogo vacío</Text>
            <Text style={styles.emptyDesc}>
              Crea un producto con sus ingredientes y simula su costo bimoneda.
            </Text>
            <Button
              title="Registrar Primer Producto"
              variant="primary"
              onPress={() => navigation.navigate('NuevaReceta')}
              style={styles.emptyAction}
            />
          </FadeInView>
        )}

        {!loading &&
          recetas.map((recipe, idx) => {
            const numIngs =
              recipe.RecetaIngredientes?.length || recipe.Ingredientes?.length || 0;
            const hasPrice =
              recipe.precio_sugerido != null && parseFloat(String(recipe.precio_sugerido)) > 0;
            return (
              <FadeInView key={recipe.id_receta} delay={Math.min(120, idx * 30)}>
                <Card style={styles.recipeCard}>
                  <TouchableOpacity
                    activeOpacity={0.75}
                    onPress={() => handleOpenReceta(recipe.id_receta)}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.iconBox}>
                        <Icon icon={CakeSlice} size={22} color={colors.metricText1} />
                      </View>
                      <View style={styles.cardInfo}>
                        <Text style={styles.recipeName} numberOfLines={1}>
                          {recipe.nombre_receta}
                        </Text>
                        <Text style={styles.recipeDesc} numberOfLines={2}>
                          {recipe.instrucciones || recipe.descripcion || 'Sin notas de preparación'}
                        </Text>
                      </View>
                      <Icon icon={ChevronRight} size={22} color={colors.outline} />
                    </View>
                  </TouchableOpacity>

                  <View style={styles.recipeMeta}>
                    <View
                      style={[
                        styles.metaPill,
                        {
                          backgroundColor: numIngs > 0 ? colors.surfaceContainerLow : colors.metricBg2,
                          borderColor: numIngs > 0 ? colors.borderWarm : colors.metricBorder2,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.metaPillText,
                          { color: numIngs > 0 ? colors.onSurfaceVariant : colors.metricText2 },
                        ]}
                      >
                        {numIngs} {numIngs === 1 ? 'ingrediente' : 'ingredientes'}
                      </Text>
                    </View>
                    <View
                      style={[
                        styles.metaPill,
                        { backgroundColor: colors.metricBg4, borderColor: colors.metricBorder4 },
                      ]}
                    >
                      <Text style={[styles.metaPillText, { color: colors.metricText4 }]}>
                        {recipe.rendimiento || '1'} porción(es)
                      </Text>
                    </View>
                  </View>

                  <View style={styles.cardFooter}>
                    <View style={styles.priceWrap}>
                      {hasPrice ? (
                        <Text style={styles.priceText}>{format(recipe.precio_sugerido)}</Text>
                      ) : (
                        <Text style={styles.noPriceText}>Sin precio</Text>
                      )}
                    </View>

                    <View style={styles.cardActions}>
                      <PressableScale
                        style={styles.actionView}
                        onPress={() => handleOpenReceta(recipe.id_receta)}
                        accessibilityRole="button"
                        accessibilityLabel={`Ver detalle de ${recipe.nombre_receta}`}
                      >
                        <Icon icon={Eye} size={18} color={colors.primary} />
                      </PressableScale>
                      <PressableScale
                        style={styles.actionEdit}
                        onPress={() => editarProducto(recipe)}
                        accessibilityRole="button"
                        accessibilityLabel={`Editar ${recipe.nombre_receta}`}
                      >
                        <Icon icon={Edit3} size={18} color={colors.primary} />
                      </PressableScale>
                      <PressableScale
                        style={styles.actionDelete}
                        onPress={() => eliminarProducto(recipe)}
                        accessibilityRole="button"
                        accessibilityLabel={`Eliminar ${recipe.nombre_receta}`}
                      >
                        <Icon icon={Trash2} size={18} color={colors.error} />
                      </PressableScale>
                    </View>
                  </View>
                </Card>
              </FadeInView>
            );
          })}
      </ScrollView>

      <RecetaDetalleModal
        visible={showDetalle}
        onClose={() => setShowDetalle(false)}
        recetaId={selectedRecetaId}
        onOpenCalculadora={(id) => handleOpenCalculadora(id)}
      />

      <CalculadoraModal
        visible={showCalculadora}
        onClose={() => setShowCalculadora(false)}
        initialRecetaId={selectedRecetaId}
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.sm },
    header: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.xs,
      paddingTop: 4,
      flexWrap: 'wrap',
      gap: spacing.sm,
    },
    headerTitleRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      flex: 1,
    },
    headerTextWrap: { flex: 1 },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    title: { ...typography.headlineMd, color: colors.onSurface, fontSize: 21 },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, marginTop: 1 },
    headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    calcBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 14,
      minHeight: 44,
      borderRadius: borderRadius.lg,
    },
    calcBtnText: { ...typography.labelBold, color: colors.metricText1, fontSize: 13 },
    recipeCard: {
      marginBottom: spacing.xs,
      gap: spacing.sm,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
    },
    cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    iconBox: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    cardInfo: { flex: 1, gap: 2 },
    recipeName: { ...typography.productTitle, color: colors.onSurface },
    recipeDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    recipeMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.base },
    metaPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
      borderWidth: 1,
    },
    metaPillText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interSemiBold,
      fontSize: 11,
    },
    cardFooter: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      gap: spacing.base,
      paddingTop: spacing.sm,
      borderTopWidth: 1,
      borderTopColor: colors.borderWarm,
    },
    priceWrap: { flex: 1 },
    priceText: {
      ...typography.labelBold,
      ...tabularNums,
      fontFamily: fonts.poppinsSemiBold,
      fontSize: 15,
      color: colors.primary,
    },
    noPriceText: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    cardActions: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
    },
    actionView: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      justifyContent: 'center',
      alignItems: 'center',
    },
    actionEdit: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      justifyContent: 'center',
      alignItems: 'center',
    },
    actionDelete: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.metricBg2,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      justifyContent: 'center',
      alignItems: 'center',
    },
    skeletonList: { gap: spacing.sm },
    emptyCard: {
      alignItems: 'center',
      justifyContent: 'center',
      padding: spacing.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      marginTop: spacing.md,
      gap: spacing.base,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface, marginTop: spacing.xs },
    emptyDesc: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    emptyAction: { marginTop: spacing.xs },
  });
