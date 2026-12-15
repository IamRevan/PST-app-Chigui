import { useState, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Alert, RefreshControl } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Badge, Button, PressableScale, FadeInView, SkeletonBox } from '../../components/ui';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import {
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
} from '../../lib/theme';
import { useRecetas } from '../../lib/hooks/useRecetas';
import { useCurrency } from '../../lib/currency';
import apiClient from '../../lib/api/client';
import { ENDPOINTS } from '../../lib/api/endpoints';
import { RecetaDetalleModal } from './RecetaDetalleModal';
import { CalculadoraModal } from './CalculadoraModal';

export const RecipesScreen = () => {
  const navigation = useNavigation();
  const { data: rawRecetas, loading, refetch } = useRecetas();
  const { format } = useCurrency();
  const recetas = Array.isArray(rawRecetas) ? rawRecetas : (rawRecetas?.recetas || []);

  // Refresca al volver a la pantalla (nueva receta, etc.)
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const [selectedRecetaId, setSelectedRecetaId] = useState(null);
  const [showDetalle, setShowDetalle] = useState(false);
  const [showCalculadora, setShowCalculadora] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const handleOpenReceta = (id) => {
    setSelectedRecetaId(id);
    setShowDetalle(true);
  };

  const handleOpenCalculadora = (id = null) => {
    setSelectedRecetaId(id);
    setShowCalculadora(true);
  };

  const editarProducto = (receta) => {
    navigation.navigate('NuevaReceta', { receta });
  };

  const eliminarProducto = (receta) => {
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
              refetch();
            } catch (err) {
              Alert.alert('Error', err.message || 'No se pudo eliminar el producto');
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
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Volver"
            >
              <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
            </TouchableOpacity>
            <View>
              <Text style={styles.title}>Productos</Text>
              <Text style={styles.subtitle}>Catálogo de productos y costos</Text>
            </View>
          </View>
          <View style={styles.headerActions}>
            <PressableScale
              style={styles.calcBtn}
              onPress={() => handleOpenCalculadora(null)}
              accessibilityRole="button"
              accessibilityLabel="Abrir calculadora de precios"
            >
              <MaterialIcons name="calculate" size={18} color={colors.primary} />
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
            <SkeletonBox height={148} radius={borderRadius.lg} />
            <SkeletonBox height={148} radius={borderRadius.lg} />
            <SkeletonBox height={148} radius={borderRadius.lg} />
          </View>
        )}

        {!loading && recetas.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="bakery-dining" size={48} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin productos registrados</Text>
            <Text style={styles.emptyDesc}>Crea un producto con sus ingredientes y su costo.</Text>
            <Button
              title="Registrar Primer Producto"
              variant="primary"
              onPress={() => navigation.navigate('NuevaReceta')}
              style={{ marginTop: spacing.md }}
            />
          </FadeInView>
        )}

        {!loading &&
          recetas.map((recipe, idx) => {
            const numIngs =
              recipe.RecetaIngredientes?.length || recipe.Ingredientes?.length || 0;
            return (
              <FadeInView key={recipe.id_receta} delay={Math.min(120, idx * 30)}>
                <Card style={styles.recipeCard}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    onPress={() => handleOpenReceta(recipe.id_receta)}
                  >
                    <View style={styles.cardHeader}>
                      <View style={styles.iconBox}>
                        <MaterialIcons name="cake" size={24} color={colors.primary} />
                      </View>
                      <View style={styles.cardInfo}>
                        <Text style={styles.recipeName}>{recipe.nombre_receta}</Text>
                        <Text style={styles.recipeDesc} numberOfLines={1}>
                          {recipe.instrucciones || recipe.descripcion || 'Sin instrucciones adicionales'}
                        </Text>
                      </View>
                      <MaterialIcons name="chevron-right" size={22} color={colors.outline} />
                    </View>
                  </TouchableOpacity>

                  <View style={styles.recipeMeta}>
                    <Badge
                      label={`${numIngs} ingredientes`}
                      variant={numIngs > 0 ? 'default' : 'critical'}
                    />
                    <Badge
                      label={recipe.rendimiento || '1 porción'}
                      variant="success"
                    />
                    <Badge
                      label={format(recipe.precio_sugerido || 0)}
                      variant="warning"
                    />
                  </View>

                  <View style={styles.cardActions}>
                    <PressableScale
                      style={styles.actionEdit}
                      onPress={() => editarProducto(recipe)}
                      accessibilityRole="button"
                      accessibilityLabel={`Editar ${recipe.nombre_receta}`}
                    >
                      <MaterialIcons name="edit" size={16} color={colors.primary} />
                      <Text style={styles.actionEditText}>Editar</Text>
                    </PressableScale>
                    <PressableScale
                      style={styles.actionDelete}
                      onPress={() => eliminarProducto(recipe)}
                      accessibilityRole="button"
                      accessibilityLabel={`Eliminar ${recipe.nombre_receta}`}
                    >
                      <MaterialIcons name="delete" size={16} color={colors.error} />
                      <Text style={styles.actionDeleteText}>Eliminar</Text>
                    </PressableScale>
                  </View>
                </Card>
              </FadeInView>
            );
          })}
      </ScrollView>

      {/* Modales de detalle y calculadora */}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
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
    gap: spacing.xs,
  },
  backBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'flex-start',
  },
  title: { ...typography.headlineMd, color: colors.onSurface, fontSize: 22 },
  subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, marginTop: -2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  calcBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.metricBg1,
    borderWidth: 1,
    borderColor: colors.metricBorder1,
    paddingHorizontal: 12,
    height: 40,
    borderRadius: borderRadius.md,
  },
  calcBtnText: { ...typography.labelBold, color: colors.primary, fontSize: 13 },
  recipeCard: { marginBottom: spacing.xs, gap: spacing.sm, padding: spacing.md },
  cardHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  iconBox: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.md,
    backgroundColor: `${colors.primaryContainer}30`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cardInfo: { flex: 1 },
  recipeName: { ...typography.productTitle, color: colors.onSurface },
  recipeDesc: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  recipeMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: spacing.sm,
    marginTop: spacing.xs,
    paddingTop: spacing.sm,
    borderTopWidth: 1,
    borderTopColor: colors.borderWarm,
  },
  actionEdit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.md,
    backgroundColor: `${colors.primaryContainer}20`,
  },
  actionEditText: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.primary },
  actionDelete: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: borderRadius.md,
    backgroundColor: `${colors.error}14`,
  },
  actionDeleteText: { ...typography.labelCaption, fontFamily: fonts.interBold, color: colors.error },
  skeletonList: { gap: spacing.sm },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.xl,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    marginTop: spacing.md,
  },
  emptyTitle: { ...typography.titleSm, color: colors.onSurface, marginTop: spacing.sm },
  emptyDesc: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center', marginTop: 4 },
});
