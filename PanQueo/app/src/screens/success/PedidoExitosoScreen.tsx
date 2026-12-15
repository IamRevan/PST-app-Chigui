import { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button } from '../../components/ui';
import { fonts, typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export interface DetallePedidoExitoso {
  id_detalle?: number;
  id_receta?: number;
  cantidad?: number | string;
  Receta?: {
    nombre_receta?: string;
  };
}

export interface PedidoExitosoData {
  id_pedido?: number;
  estado_entrega?: string;
  DetallePedidos?: DetallePedidoExitoso[];
}

export interface PedidoExitosoScreenProps {
  navigation: any;
  route?: any;
}

export const PedidoExitosoScreen = ({ navigation, route }: PedidoExitosoScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const pedido: PedidoExitosoData = route?.params?.pedido || {};
  const detalles: DetallePedidoExitoso[] = Array.isArray(pedido.DetallePedidos)
    ? pedido.DetallePedidos
    : [];

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <View style={styles.successIcon}>
            <View style={styles.iconCircle}>
              <MaterialIcons name="check-circle" size={50} color={colors.metricText4} />
            </View>
          </View>

          <Text style={styles.title}>¡Pedido Registrado con Éxito!</Text>
          <Text style={styles.subtitle}>
            El pedido quedó registrado con estado "{pedido.estado_entrega || 'Por Preparar'}".
          </Text>

          <View style={styles.summaryBox}>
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
                      <Text style={styles.itemQty}>× {parseFloat(String(d.cantidad || 1))}</Text>
                    </View>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.fifoNotice}>
              <MaterialIcons name="inventory-2" size={18} color={colors.metricText1} />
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
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    scroll: { flex: 1, backgroundColor: colors.surface },
    container: {
      flexGrow: 1,
      justifyContent: 'center',
      alignItems: 'center',
      padding: spacing.gutter,
      paddingVertical: spacing.xl,
    },
    card: {
      width: '100%',
      maxWidth: spacing.containerMax,
      alignSelf: 'center',
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.lg,
      ...shadows.md,
      gap: spacing.md,
      alignItems: 'center',
    },
    successIcon: { marginBottom: spacing.xs },
    iconCircle: {
      width: 88,
      height: 88,
      borderRadius: 44,
      backgroundColor: colors.metricBg4,
      borderWidth: 1,
      borderColor: colors.metricBorder4,
      alignItems: 'center',
      justifyContent: 'center',
    },
    title: { ...typography.headlineMd, color: colors.onSurface, textAlign: 'center' },
    subtitle: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      maxWidth: 320,
    },
    summaryBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      width: '100%',
      gap: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    orderHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    orderId: { ...typography.labelBold, ...tabularNums, color: colors.onSurfaceVariant },
    statusBadge: {
      backgroundColor: colors.enCocinaBg,
      paddingHorizontal: spacing.sm,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.full,
    },
    statusText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      color: colors.enCocina,
      textTransform: 'uppercase',
    },
    items: { gap: spacing.base },
    itemRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
    itemInfo: { flex: 1 },
    itemName: { ...typography.bodyMd, color: colors.onSurface },
    itemQty: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    fifoNotice: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.base,
      backgroundColor: colors.metricBg1,
      padding: spacing.sm,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
    },
    fifoText: { ...typography.bodySm, color: colors.metricText1, flex: 1, fontSize: 12 },
    actions: { width: '100%', gap: spacing.base, marginTop: spacing.xs },
  });
