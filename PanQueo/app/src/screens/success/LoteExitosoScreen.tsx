import { useMemo } from 'react';
import { View, Text, StyleSheet, ScrollView } from 'react-native';
import {
  CheckCircle2,
  Package,
  PlusSquare,
  Edit3,
  PlusCircle,
  FileText,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Button, Icon } from '../../components/ui';
import { typography, spacing, borderRadius, shadows, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

export interface LoteExitosoParams {
  nombre?: string;
  unidad?: string;
  cantidad?: number | string | null;
  tipo?: 'entrada' | 'ajuste' | string;
  motivo?: string;
}

export interface LoteExitosoScreenProps {
  navigation: any;
  route?: any;
}

export const LoteExitosoScreen = ({ navigation, route }: LoteExitosoScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const params: LoteExitosoParams = route?.params || {};
  const nombre = params.nombre || 'Ingrediente';
  const unidad = params.unidad || '';
  const cantidad = params.cantidad != null ? parseFloat(String(params.cantidad)) : null;
  const esAjuste = params.tipo === 'ajuste';
  const motivo = params.motivo || '';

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
              <Icon icon={CheckCircle2} size={50} color={colors.metricText4} />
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

          <View style={styles.summaryBox}>
            <View style={styles.productRow}>
              <View style={styles.productIcon}>
                <Icon
                  icon={esAjuste ? Package : PlusSquare}
                  size={28}
                  color={colors.metricText1}
                />
              </View>
              <View style={styles.productInfo}>
                <Text style={styles.productName}>{nombre}</Text>
                <Text style={styles.productSku}>
                  {esAjuste ? 'Ajuste de inventario' : 'Nuevo lote'}
                </Text>
              </View>
            </View>
            <View style={styles.divider} />
            <View style={styles.detailsRow}>
              <View style={styles.detailCol}>
                <Text style={styles.detailLabel}>Tipo</Text>
                <View style={styles.detailChip}>
                  <Icon
                    icon={esAjuste ? Edit3 : PlusCircle}
                    size={16}
                    color={colors.tertiary}
                  />
                  <Text style={styles.detailChipText}>{esAjuste ? 'Ajuste' : 'Entrada'}</Text>
                </View>
              </View>
              {cantidad != null && (
                <View style={styles.detailCol}>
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
                <Icon icon={FileText} size={16} color={colors.onSurfaceVariant} />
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
    subtitle: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center' },
    summaryBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      width: '100%',
      gap: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    productRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    productIcon: {
      width: 56,
      height: 56,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      alignItems: 'center',
      justifyContent: 'center',
    },
    productInfo: { flex: 1 },
    productName: { ...typography.titleSm, color: colors.onSurface },
    productSku: { ...typography.bodySm, color: colors.onSurfaceVariant },
    divider: { height: 1, backgroundColor: colors.borderWarm },
    detailsRow: { flexDirection: 'row', gap: spacing.md },
    detailCol: { flex: 1 },
    detailLabel: { ...typography.bodySm, color: colors.onSurfaceVariant },
    detailChip: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, marginTop: spacing.xs },
    detailChipText: { ...typography.labelBold, color: colors.tertiary },
    stockBadge: {
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: spacing.base,
      paddingVertical: spacing.xs,
      borderRadius: borderRadius.md,
      marginTop: spacing.xs,
      alignSelf: 'flex-start',
    },
    stockText: { ...typography.labelBold, ...tabularNums, color: colors.onPrimaryContainer },
    logNotice: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.base },
    logText: { ...typography.bodySm, color: colors.onSurfaceVariant, flex: 1 },
    actions: { width: '100%', gap: spacing.base, marginTop: spacing.xs },
  });
