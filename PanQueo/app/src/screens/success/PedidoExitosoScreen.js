import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button } from '../../components/ui';
import { colors, typography, spacing, borderRadius, shadows } from '../../lib/theme';

export const PedidoExitosoScreen = ({ navigation, route }) => {
  const pedido = route?.params?.pedido || {};
  const detalles = Array.isArray(pedido.DetallePedidos) ? pedido.DetallePedidos : [];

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

        <Text style={styles.title}>¡Pedido Registrado con Éxito!</Text>
        <Text style={styles.subtitle}>
          El pedido quedó registrado con estado "{pedido.estado_entrega || 'Por Preparar'}".
        </Text>

        <View style={styles.summaryCard}>
          <View style={styles.orderHeader}>
            <Text style={styles.orderId}>PEDIDO #{pedido.id_pedido ?? '—'}</Text>
            <View style={styles.statusBadge}>
              <Text style={styles.statusText}>{pedido.estado_entrega || 'Por Preparar'}</Text>
            </View>
          </View>

          {detalles.length > 0 && (
            <View style={styles.items}>
              {detalles.map((d, i) => (
                <View key={d.id_detalle || i} style={styles.itemRow}>
                  <MaterialIcons name="cake" size={20} color={colors.primary} />
                  <View style={styles.itemInfo}>
                    <Text style={styles.itemName}>
                      {d.Receta?.nombre_receta || `Receta #${d.id_receta}`}
                    </Text>
                    <Text style={styles.itemQty}>× {parseFloat(d.cantidad || 1)}</Text>
                  </View>
                </View>
              ))}
            </View>
          )}

          <View style={styles.fifoNotice}>
            <MaterialIcons name="inventory-2" size={18} color={colors.onPrimaryContainer} />
            <Text style={styles.fifoText}>
              El descuento FIFO de ingredientes se aplicará al pasar el pedido a "En Cocina".
            </Text>
          </View>
        </View>

        <View style={styles.actions}>
          <Button
            title="Ver Lista de Pedidos"
            variant="primary"
            onPress={() => navigation.navigate('Tabs', { screen: 'Pedidos' })}
          />
          <Button
            title="Ir al Dashboard"
            variant="outline"
            onPress={() => navigation.navigate('Tabs', { screen: 'Dashboard' })}
          />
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
  subtitle: { ...typography.bodyMd, color: colors.onSurfaceVariant, textAlign: 'center', maxWidth: 320 },
  summaryCard: {
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.xl,
    padding: spacing.lg,
    width: '100%',
    gap: spacing.md,
    ...shadows.md,
    borderWidth: 1,
    borderColor: colors.surfaceVariant,
  },
  orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  orderId: { ...typography.labelBold, color: colors.outline },
  statusBadge: { backgroundColor: colors.enCocinaBg, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: 999 },
  statusText: { ...typography.labelCaption, color: colors.enCocina, textTransform: 'uppercase' },
  items: { gap: spacing.sm },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  itemInfo: { flex: 1 },
  itemName: { ...typography.bodyMd, color: colors.onSurface },
  itemQty: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
  fifoNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.base,
    backgroundColor: '#FFF8E1',
    padding: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.primaryContainer,
  },
  fifoText: { ...typography.bodySm, color: colors.onPrimaryContainer, flex: 1 },
  actions: { width: '100%', gap: spacing.sm, marginTop: spacing.md },
});
