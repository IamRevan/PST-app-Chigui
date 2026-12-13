import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button } from '../../components/ui';
import { colors, typography, spacing, borderRadius, shadows } from '../../lib/theme';

export const LoteExitosoScreen = ({ navigation, route }) => {
  const params = route?.params || {};
  const nombre = params.nombre || 'Ingrediente';
  const unidad = params.unidad || '';
  const cantidad = params.cantidad != null ? parseFloat(params.cantidad) : null;
  const esAjuste = params.tipo === 'ajuste';
  const motivo = params.motivo || '';

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.successIcon}>
          <View style={styles.iconCircle}>
            <MaterialIcons name="check-circle" size={52} color={colors.onTertiaryContainer} />
          </View>
        </View>

        <Text style={styles.title}>
          {esAjuste ? '¡Ajuste Realizado con Éxito!' : '¡Stock Registrado con Éxito!'}
        </Text>
        <Text style={styles.subtitle}>
          {esAjuste
            ? 'El inventario físico ha sido actualizado correctamente.'
            : 'El nuevo lote fue registrado correctamente.'}
        </Text>

        <View style={styles.summaryCard}>
          <View style={styles.productRow}>
            <View style={styles.productIcon}>
              <MaterialIcons
                name={esAjuste ? 'inventory-2' : 'add-box'}
                size={30}
                color={colors.primary}
              />
            </View>
            <View style={styles.productInfo}>
              <Text style={styles.productName}>{nombre}</Text>
              <Text style={styles.productSku}>{esAjuste ? 'Ajuste de inventario' : 'Nuevo lote'}</Text>
            </View>
          </View>
          <View style={styles.divider} />
          <View style={styles.detailsRow}>
            <View>
              <Text style={styles.detailLabel}>Tipo</Text>
              <View style={styles.detailChip}>
                <MaterialIcons
                  name={esAjuste ? 'edit' : 'add-circle-outline'}
                  size={16}
                  color={colors.tertiary}
                />
                <Text style={styles.detailChipText}>{esAjuste ? 'Ajuste' : 'Entrada'}</Text>
              </View>
            </View>
            {cantidad != null && (
              <View>
                <Text style={styles.detailLabel}>Cantidad</Text>
                <View style={styles.stockBadge}>
                  <Text style={styles.stockText}>
                    {cantidad} {unidad}
                  </Text>
                </View>
              </View>
            )}
          </View>
          {motivo ? (
            <View style={styles.logNotice}>
              <MaterialIcons name="notes" size={16} color={colors.onSurfaceVariant} />
              <Text style={styles.logText}>{motivo}</Text>
            </View>
          ) : null}
        </View>

        <View style={styles.actions}>
          <Button
            title="Ver Inventario"
            variant="primary"
            onPress={() => navigation.navigate('Tabs', { screen: 'Inventario' })}
          />
          <Button title="Volver" variant="outline" onPress={() => navigation.goBack()} />
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  scroll: { flex: 1 },
  container: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.gutter, paddingVertical: spacing.xl, gap: spacing.md },
  successIcon: { marginBottom: spacing.md },
  iconCircle: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: colors.tertiaryContainer,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadows.md,
  },
  title: { ...typography.headlineMd, color: colors.onSurface, textAlign: 'center' },
  subtitle: { ...typography.bodyMd, color: colors.onSurfaceVariant, textAlign: 'center' },
  summaryCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    width: '100%',
    gap: spacing.md,
    ...shadows.md,
    borderWidth: 1,
    borderColor: `${colors.outlineVariant}4D`,
  },
  productRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  productIcon: { width: 64, height: 64, borderRadius: borderRadius.lg, backgroundColor: colors.surfaceContainer, alignItems: 'center', justifyContent: 'center' },
  productInfo: { flex: 1 },
  productName: { ...typography.titleSm, color: colors.onSurface },
  productSku: { ...typography.bodySm, color: colors.onSurfaceVariant },
  divider: { height: 1, backgroundColor: `${colors.outlineVariant}4D` },
  detailsRow: { flexDirection: 'row', gap: spacing.md },
  detailLabel: { ...typography.bodySm, color: colors.onSurfaceVariant },
  detailChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
  detailChipText: { ...typography.labelBold, color: colors.tertiary },
  stockBadge: { backgroundColor: colors.primaryContainer, paddingHorizontal: spacing.base, paddingVertical: spacing.xs, borderRadius: borderRadius.md, marginTop: spacing.xs, alignSelf: 'flex-start' },
  stockText: { ...typography.labelBold, color: colors.onPrimaryContainer },
  logNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs },
  logText: { ...typography.bodySm, color: colors.onSurfaceVariant, flex: 1 },
  actions: { width: '100%', gap: spacing.sm, marginTop: spacing.md },
});
