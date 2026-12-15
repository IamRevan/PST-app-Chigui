import { useState, useCallback, useMemo, type ComponentProps } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from 'react-native';
import { MaterialIcons } from '@expo/vector-icons';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Badge, PressableScale, FadeInView, SkeletonBox } from '../../components/ui';
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useAlertasInventario } from '../../lib/hooks/useInventario';

type ThemeColors = ReturnType<typeof useTheme>['colors'];
type MaterialIconName = ComponentProps<typeof MaterialIcons>['name'];
type BadgeVariant =
  | 'success'
  | 'warning'
  | 'critical'
  | 'info'
  | 'default'
  | 'pendiente'
  | 'enCocina'
  | 'listo'
  | 'entregado';

interface ScreenProps {
  navigation: any;
  route?: any;
}

interface AlertaIngredienteRef {
  id_ingrediente?: number;
  nombre_ing?: string;
  unidad_medida?: string;
}

interface AlertaVencimientoItem {
  id_lote?: number;
  id_ingrediente?: number;
  cantidad?: number | string;
  cantidad_actual?: number | string;
  diasRestantes?: number | string;
  dias?: number | string;
  unidad?: string;
  fechaVencimiento?: string;
  fecha_venc?: string;
  ingrediente?: string | AlertaIngredienteRef | null;
}

interface AlertaStockBajoItem {
  id_ingrediente?: number;
  nombre_ing?: string;
  nombre?: string;
  unidad_medida?: string;
  unidad?: string;
  stock_actual?: number | string;
  stockActual?: number | string;
  cantidad?: number | string;
  stock_minimo?: number | string;
  stockMinimo?: number | string;
}

interface AlertasInventarioResponse {
  proximosAVencer?: AlertaVencimientoItem[];
  stockBajo?: AlertaStockBajoItem[];
}

type NotifType = 'expiring' | 'low';
type NotifSeverity = 'err' | 'warn';
type NotifConfigKey = `${NotifType}_${NotifSeverity}`;

interface NotificacionItem {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  type: NotifType;
  severity: NotifSeverity;
  badgeLabel: string;
  ingredienteId: number | null;
  target: string;
}

interface NotifTypeConfig {
  icon: MaterialIconName;
  color: string;
  iconBg: string;
  badgeVariant: BadgeVariant;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const FILTERS = ['Todas', 'Próximos a vencer', 'Stock bajo'] as const;
type NotifFilter = (typeof FILTERS)[number];

export const NotificacionesScreen = ({ navigation }: ScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { data: rawAlertas, loading, refetch } = useAlertasInventario();
  const [filter, setFilter] = useState<NotifFilter>('Todas');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const alertasData = (rawAlertas || {}) as AlertasInventarioResponse;
  const proximos: AlertaVencimientoItem[] = Array.isArray(alertasData.proximosAVencer)
    ? alertasData.proximosAVencer
    : [];
  const stockBajo: AlertaStockBajoItem[] = Array.isArray(alertasData.stockBajo)
    ? alertasData.stockBajo
    : [];
  const criticosCount = proximos.filter((item) => {
    const dias = Number(item.diasRestantes ?? item.dias ?? 0);
    return Number.isFinite(dias) && dias <= 3;
  }).length;

  const notificaciones: NotificacionItem[] = [
    ...proximos.map((item, idx): NotificacionItem => {
      const ingObj =
        item.ingrediente && typeof item.ingrediente === 'object' ? item.ingrediente : null;
      const nombre =
        ingObj?.nombre_ing ||
        (typeof item.ingrediente === 'string' ? item.ingrediente : 'Ingrediente');
      const unidad = ingObj?.unidad_medida || item.unidad || '';
      const cantidad = toNum(item.cantidad ?? item.cantidad_actual);
      const diasRaw = item.diasRestantes ?? item.dias;
      const dias = diasRaw != null ? Number(diasRaw) : null;
      const isCrit = dias !== null ? dias <= 3 : true;
      const fechaVenc = item.fechaVencimiento || item.fecha_venc;
      const ingId = ingObj?.id_ingrediente || item.id_ingrediente || null;

      return {
        id: `venc-${item.id_lote || idx}`,
        title: nombre,
        subtitle: item.id_lote
          ? `Lote #${item.id_lote} · ${cantidad} ${unidad}`.trim()
          : `${cantidad} ${unidad}`.trim(),
        date: fechaVenc
          ? `Vence: ${String(fechaVenc).slice(0, 10)}`
          : 'Próximo a vencer',
        type: 'expiring',
        severity: isCrit ? 'err' : 'warn',
        badgeLabel:
          dias !== null ? (dias <= 0 ? 'Vence hoy' : `${dias}d restantes`) : 'Vencimiento',
        ingredienteId: ingId,
        target: ingId ? 'DetalleProducto' : 'AlertasVencimiento',
      };
    }),
    ...stockBajo.map((item, idx): NotificacionItem => {
      const nombre = item.nombre_ing || item.nombre || 'Ingrediente';
      const unidad = item.unidad_medida || item.unidad || '';
      const stockActual = toNum(item.stock_actual ?? item.stockActual ?? item.cantidad);
      const stockMinimo = toNum(item.stock_minimo ?? item.stockMinimo);
      const isOut = stockActual <= 0;
      const ingId = item.id_ingrediente || null;

      return {
        id: `stock-${ingId || idx}`,
        title: nombre,
        subtitle: `Disponible: ${stockActual} ${unidad} · Mín: ${stockMinimo} ${unidad}`.trim(),
        date: 'Reposición recomendada',
        type: 'low',
        severity: isOut ? 'err' : 'warn',
        badgeLabel: isOut ? 'Sin Stock' : 'Stock Bajo',
        ingredienteId: ingId,
        target: ingId ? 'DetalleProducto' : 'Inventario',
      };
    }),
  ];

  const filteredNotifs = notificaciones.filter((n) => {
    if (filter === 'Próximos a vencer') return n.type === 'expiring';
    if (filter === 'Stock bajo') return n.type === 'low';
    return true;
  });

  const typeConfig: Record<NotifConfigKey, NotifTypeConfig> = {
    expiring_err: {
      icon: 'error-outline',
      color: colors.onErrorContainer,
      iconBg: colors.errorContainer,
      badgeVariant: 'critical',
    },
    expiring_warn: {
      icon: 'schedule',
      color: colors.metricText1,
      iconBg: colors.metricBg1,
      badgeVariant: 'warning',
    },
    low_err: {
      icon: 'inventory-2',
      color: colors.onErrorContainer,
      iconBg: colors.errorContainer,
      badgeVariant: 'critical',
    },
    low_warn: {
      icon: 'warning-amber',
      color: colors.metricText1,
      iconBg: colors.metricBg1,
      badgeVariant: 'warning',
    },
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
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.backBtn}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>Centro de Alertas</Text>
          <TouchableOpacity
            onPress={handleRefresh}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            style={styles.refreshBtn}
            accessibilityRole="button"
            accessibilityLabel="Actualizar alertas"
          >
            <MaterialIcons name="refresh" size={22} color={colors.primary} />
          </TouchableOpacity>
        </View>

        {/* 3 KPIs compactos */}
        <View style={styles.kpiStrip}>
          <View style={styles.kpiCard}>
            <Text style={[styles.kpiValue, { color: colors.error }]}>{criticosCount}</Text>
            <Text style={styles.kpiLabel}>Críticos ≤ 3d</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={[styles.kpiValue, { color: colors.pendiente }]}>{proximos.length}</Text>
            <Text style={styles.kpiLabel}>Por vencer</Text>
          </View>
          <View style={styles.kpiCard}>
            <Text style={[styles.kpiValue, { color: colors.primary }]}>{stockBajo.length}</Text>
            <Text style={styles.kpiLabel}>Stock bajo</Text>
          </View>
        </View>

        {/* Filtros */}
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {FILTERS.map((f) => {
            const active = filter === f;
            return (
              <PressableScale
                key={f}
                style={[styles.filter, active && styles.filterActive]}
                onPress={() => setFilter(f)}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>{f}</Text>
              </PressableScale>
            );
          })}
        </ScrollView>

        {loading && !refreshing && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={102} radius={borderRadius.xl} />
            <SkeletonBox height={102} radius={borderRadius.xl} />
            <SkeletonBox height={102} radius={borderRadius.xl} />
          </View>
        )}

        {!loading && filteredNotifs.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons
              name={notificaciones.length === 0 ? 'check-circle-outline' : 'filter-list-off'}
              size={42}
              color={notificaciones.length === 0 ? colors.tertiary : colors.outline}
            />
            <Text style={styles.emptyTitle}>
              {notificaciones.length === 0 ? 'Todo al día' : 'Sin alertas en esta categoría'}
            </Text>
            <Text style={styles.emptySub}>
              {notificaciones.length === 0
                ? 'Cocina e inventario bajo control.'
                : 'Prueba seleccionar "Todas" para ver otras alertas activas.'}
            </Text>
            {notificaciones.length > 0 && filter !== 'Todas' && (
              <PressableScale
                style={styles.emptyActionBtn}
                onPress={() => setFilter('Todas')}
                accessibilityRole="button"
                accessibilityLabel="Ver todas las alertas"
              >
                <Text style={styles.emptyActionText}>Ver todas</Text>
              </PressableScale>
            )}
          </FadeInView>
        )}

        {!loading &&
          filteredNotifs.map((notif, idx) => {
            const key: NotifConfigKey = `${notif.type}_${notif.severity}`;
            const cfg = typeConfig[key] || typeConfig.low_warn;
            return (
              <FadeInView key={notif.id} delay={Math.min(120, idx * 25)}>
                <PressableScale
                  style={styles.notifCard}
                  onPress={() => {
                    if (notif.target === 'DetalleProducto' && notif.ingredienteId) {
                      navigation.navigate('DetalleProducto', {
                        ingredienteId: notif.ingredienteId,
                      });
                    } else if (notif.target === 'Inventario') {
                      navigation.navigate('Tabs', { screen: 'Inventario' });
                    } else if (notif.target) {
                      navigation.navigate(notif.target);
                    }
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`${notif.title}: ${notif.badgeLabel}`}
                >
                  <View style={styles.notifTopRow}>
                    <View style={[styles.notifIconWrap, { backgroundColor: cfg.iconBg }]}>
                      <MaterialIcons name={cfg.icon} size={20} color={cfg.color} />
                    </View>
                    <View style={styles.notifMainCol}>
                      <Text style={styles.notifTitle} numberOfLines={1}>
                        {notif.title}
                      </Text>
                      <Text style={styles.notifSubtitle} numberOfLines={1}>
                        {notif.subtitle}
                      </Text>
                    </View>
                    <Badge label={notif.badgeLabel} variant={cfg.badgeVariant} />
                  </View>

                  <View style={styles.notifFooter}>
                    <Text style={styles.notifDate}>{notif.date}</Text>
                    <View style={styles.notifLinkRow}>
                      <Text style={styles.notifLinkText}>Ver en Inventario</Text>
                      <MaterialIcons name="arrow-forward" size={15} color={colors.primary} />
                    </View>
                  </View>
                </PressableScale>
              </FadeInView>
            );
          })}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 48, gap: spacing.sm },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'flex-start',
    },
    refreshBtn: {
      width: 44,
      height: 44,
      justifyContent: 'center',
      alignItems: 'flex-end',
    },
    title: { ...typography.titleSm, color: colors.onSurface, fontSize: 18 },
    kpiStrip: {
      flexDirection: 'row',
      gap: 8,
    },
    kpiCard: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLowest,
      paddingVertical: 12,
      paddingHorizontal: 8,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: 'center',
      gap: 2,
      ...(isDark ? {} : shadows.sm),
    },
    kpiValue: {
      ...typography.headlineMd,
      ...tabularNums,
      fontSize: 20,
      lineHeight: 24,
    },
    kpiLabel: {
      ...typography.labelCaption,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      textAlign: 'center',
    },
    filterRow: {
      flexDirection: 'row',
      gap: 8,
      paddingVertical: 4,
    },
    filter: {
      paddingHorizontal: 14,
      minHeight: 44,
      justifyContent: 'center',
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    filterActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    filterText: {
      ...typography.labelCaption,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
      fontSize: 12.5,
    },
    filterTextActive: {
      color: colors.onPrimaryContainer,
      fontFamily: fonts.interBold,
    },
    skeletonList: { gap: spacing.sm },
    notifCard: {
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 10,
      ...(isDark ? {} : shadows.sm),
    },
    notifTopRow: {
      flexDirection: 'row',
      gap: 10,
      alignItems: 'center',
    },
    notifIconWrap: {
      width: 38,
      height: 38,
      borderRadius: borderRadius.lg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    notifMainCol: { flex: 1, gap: 2 },
    notifTitle: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 14,
    },
    notifSubtitle: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interMedium,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    notifFooter: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 8,
      borderTopWidth: 1,
      borderTopColor: colors.borderWarm,
    },
    notifDate: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    notifLinkRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    notifLinkText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
    },
    emptyCard: {
      alignItems: 'center',
      justifyContent: 'center',
      paddingVertical: 40,
      paddingHorizontal: spacing.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 8,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface, textAlign: 'center' },
    emptySub: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      paddingHorizontal: 16,
    },
    emptyActionBtn: {
      marginTop: 4,
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: 16,
      minHeight: 44,
      justifyContent: 'center',
      borderRadius: borderRadius.full,
    },
    emptyActionText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
  });
