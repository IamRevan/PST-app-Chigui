import { useState, useCallback } from 'react';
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
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from '../../lib/theme';
import { useAlertasInventario } from '../../lib/hooks/useInventario';

const FILTERS = ['Todas', 'Vencimientos', 'Stock Bajo'];

export const NotificacionesScreen = ({ navigation }) => {
  const { data: rawAlertas, loading, refetch } = useAlertasInventario();
  const [filter, setFilter] = useState('Todas');
  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const proximos = Array.isArray(rawAlertas?.proximosAVencer) ? rawAlertas.proximosAVencer : [];
  const stockBajo = Array.isArray(rawAlertas?.stockBajo) ? rawAlertas.stockBajo : [];
  const criticosCount = proximos.filter((item) => {
    const dias = Number(item.diasRestantes ?? item.dias ?? 0);
    return Number.isFinite(dias) && dias <= 3;
  }).length;

  const notificaciones = [
    ...proximos.map((item, idx) => {
      const nombre =
        item.ingrediente?.nombre_ing ||
        (typeof item.ingrediente === 'string' ? item.ingrediente : 'Ingrediente');
      const unidad = item.ingrediente?.unidad_medida || item.unidad || '';
      const cantidad = parseFloat(item.cantidad ?? item.cantidad_actual ?? 0);
      const diasRaw = item.diasRestantes ?? item.dias;
      const dias = diasRaw != null ? Number(diasRaw) : null;
      const isCrit = dias !== null ? dias <= 3 : true;
      const fechaVenc = item.fechaVencimiento || item.fecha_venc;
      const ingId = item.ingrediente?.id_ingrediente || item.id_ingrediente || null;
      const diasText =
        dias === null
          ? 'en pocos días'
          : dias <= 0
            ? 'hoy'
            : `en ${dias} día${dias === 1 ? '' : 's'}`;

      return {
        id: `venc-${item.id_lote || idx}`,
        title: nombre,
        subtitle: item.id_lote ? `Lote #${item.id_lote} · ${cantidad} ${unidad}`.trim() : `${cantidad} ${unidad}`.trim(),
        message: `Vence ${diasText} (${cantidad} ${unidad || 'unidades'}).`,
        date: fechaVenc ? `Vence: ${String(fechaVenc).slice(0, 10)}` : 'Próximo a vencer',
        type: 'critical',
        severity: isCrit ? 'err' : 'warn',
        badgeLabel: dias !== null ? (dias <= 0 ? 'Vence hoy' : `${dias}d restantes`) : 'Vencimiento',
        ingredienteId: ingId,
        target: ingId ? 'DetalleProducto' : 'AlertasVencimiento',
      };
    }),
    ...stockBajo.map((item, idx) => {
      const nombre = item.nombre_ing || item.nombre || 'Ingrediente';
      const unidad = item.unidad_medida || item.unidad || '';
      const stockActual = parseFloat(item.stock_actual ?? item.stockActual ?? item.cantidad ?? 0);
      const stockMinimo = parseFloat(item.stock_minimo ?? item.stockMinimo ?? 0);
      const isOut = stockActual <= 0;
      const ingId = item.id_ingrediente || null;

      return {
        id: `stock-${ingId || idx}`,
        title: nombre,
        subtitle: `Disponible: ${stockActual} ${unidad} · Mín: ${stockMinimo} ${unidad}`.trim(),
        message: `${nombre} tiene ${stockActual} ${unidad} (mínimo requerido: ${stockMinimo} ${unidad}).`,
        date: 'Reposición recomendada',
        type: 'warning',
        severity: isOut ? 'err' : 'warn',
        badgeLabel: isOut ? 'Sin Stock' : 'Stock Bajo',
        ingredienteId: ingId,
        target: ingId ? 'DetalleProducto' : 'Inventario',
      };
    }),
  ];

  const filteredNotifs = notificaciones.filter((n) => {
    if (filter === 'Vencimientos') return n.type === 'critical';
    if (filter === 'Stock Bajo') return n.type === 'warning';
    return true;
  });

  const typeConfig = {
    critical_err: {
      icon: 'error-outline',
      color: colors.error,
      iconBg: colors.metricBg2,
      borderAccent: colors.error,
      badgeVariant: 'critical',
    },
    critical_warn: {
      icon: 'schedule',
      color: colors.pendiente,
      iconBg: colors.metricBg1,
      borderAccent: colors.pendiente,
      badgeVariant: 'warning',
    },
    warning_err: {
      icon: 'inventory-2',
      color: colors.error,
      iconBg: colors.metricBg2,
      borderAccent: colors.error,
      badgeVariant: 'critical',
    },
    warning_warn: {
      icon: 'warning-amber',
      color: colors.pendiente,
      iconBg: colors.metricBg1,
      borderAccent: colors.pendiente,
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
          <Text style={styles.title}>Notificaciones y Alertas</Text>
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

        {/* Tira superior de 3 KPIs compactos */}
        <View style={styles.kpiStrip}>
          <View style={[styles.kpiCard, styles.kpiCardCrit]}>
            <Text style={[styles.kpiValue, { color: colors.error }]}>{criticosCount}</Text>
            <Text style={styles.kpiLabel}>Críticos ≤ 3d</Text>
          </View>
          <View style={[styles.kpiCard, styles.kpiCardWarn]}>
            <Text style={[styles.kpiValue, { color: colors.pendiente }]}>{proximos.length}</Text>
            <Text style={styles.kpiLabel}>Por vencer</Text>
          </View>
          <View style={[styles.kpiCard, styles.kpiCardStock]}>
            <Text style={[styles.kpiValue, { color: colors.primary }]}>{stockBajo.length}</Text>
            <Text style={styles.kpiLabel}>Stock bajo</Text>
          </View>
        </View>

        <View style={styles.filterRow}>
          {FILTERS.map((f) => (
            <PressableScale
              key={f}
              style={[styles.filter, filter === f && styles.filterActive]}
              onPress={() => setFilter(f)}
              accessibilityRole="tab"
              accessibilityState={{ selected: filter === f }}
            >
              <Text style={[styles.filterText, filter === f && styles.filterTextActive]}>{f}</Text>
            </PressableScale>
          ))}
        </View>

        {loading && !refreshing && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={96} radius={borderRadius.lg} />
            <SkeletonBox height={96} radius={borderRadius.lg} />
            <SkeletonBox height={96} radius={borderRadius.lg} />
          </View>
        )}

        {!loading && filteredNotifs.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons
              name={notificaciones.length === 0 ? 'check-circle-outline' : 'filter-list-off'}
              size={44}
              color={notificaciones.length === 0 ? colors.tertiary : colors.outline}
            />
            <Text style={styles.emptyTitle}>
              {notificaciones.length === 0 ? 'Todo en orden' : 'Sin alertas en esta categoría'}
            </Text>
            <Text style={styles.emptySub}>
              {notificaciones.length === 0
                ? 'No hay alertas críticas ni ingredientes próximos a vencer.'
                : `No se encontraron alertas para el filtro "${filter}".`}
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
            const cfg = typeConfig[`${notif.type}_${notif.severity}`] || typeConfig.warning_warn;
            return (
              <FadeInView key={notif.id} delay={Math.min(120, idx * 30)}>
                <PressableScale
                  style={[styles.notifCard, { borderLeftColor: cfg.borderAccent }]}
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
                >
                  <View style={styles.notifRow}>
                    <View style={[styles.notifIconWrap, { backgroundColor: cfg.iconBg }]}>
                      <MaterialIcons name={cfg.icon} size={20} color={cfg.color} />
                    </View>
                    <View style={styles.notifContent}>
                      <View style={styles.notifHeader}>
                        <Text style={styles.notifTitle} numberOfLines={1}>{notif.title}</Text>
                        <Badge label={notif.badgeLabel} variant={cfg.badgeVariant} />
                      </View>
                      <Text style={styles.notifSubtitle} numberOfLines={1}>
                        {notif.subtitle}
                      </Text>
                      <Text style={styles.notifMessage} numberOfLines={2}>
                        {notif.message}
                      </Text>
                      <View style={styles.notifFooter}>
                        <Text style={styles.notifDate}>{notif.date}</Text>
                        <MaterialIcons name="chevron-right" size={18} color={colors.outline} />
                      </View>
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.sm },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: spacing.xs,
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
  title: { ...typography.titleSm, color: colors.onSurface },
  kpiStrip: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginBottom: spacing.xs,
  },
  kpiCard: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: spacing.sm,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    gap: 2,
    ...shadows.sm,
  },
  kpiCardCrit: {
    backgroundColor: colors.metricBg2,
    borderColor: colors.metricBorder2,
  },
  kpiCardWarn: {
    backgroundColor: colors.metricBg1,
    borderColor: colors.metricBorder1,
  },
  kpiCardStock: {
    backgroundColor: colors.surfaceContainerLowest,
    borderColor: colors.borderWarm,
  },
  kpiValue: {
    ...typography.headlineMd,
    ...tabularNums,
    fontSize: 18,
    lineHeight: 22,
  },
  kpiLabel: {
    ...typography.labelCaption,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    textAlign: 'center',
  },
  filterRow: { flexDirection: 'row', gap: spacing.base, marginBottom: spacing.xs },
  filter: {
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    minHeight: 38,
    justifyContent: 'center',
    borderRadius: borderRadius.full,
    backgroundColor: colors.surfaceContainerLow,
    borderWidth: 1,
    borderColor: colors.borderWarm,
  },
  filterActive: { backgroundColor: colors.primaryContainer, borderColor: colors.primaryContainer },
  filterText: { ...typography.labelCaption, fontFamily: fonts.interSemiBold, color: colors.onSurfaceVariant },
  filterTextActive: { color: colors.onPrimaryContainer, fontFamily: fonts.interBold },
  skeletonList: { gap: spacing.sm },
  notifCard: {
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    backgroundColor: colors.surfaceContainerLowest,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    borderLeftWidth: 4,
    ...shadows.sm,
  },
  notifRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start' },
  notifIconWrap: {
    width: 38,
    height: 38,
    borderRadius: borderRadius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifContent: { flex: 1, gap: 3 },
  notifHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  notifTitle: { ...typography.labelBold, color: colors.onSurface, flex: 1 },
  notifSubtitle: { ...typography.metadata, ...tabularNums, fontFamily: fonts.interSemiBold, color: colors.onSurfaceVariant },
  notifMessage: { ...typography.bodySm, color: colors.onSurfaceVariant, fontSize: 13 },
  notifFooter: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 2 },
  notifDate: { ...typography.metadata, ...tabularNums, color: colors.outline },
  emptyCard: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: spacing.lg,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: spacing.sm,
  },
  emptyTitle: { ...typography.titleSm, color: colors.onSurface, textAlign: 'center' },
  emptySub: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: 'center', paddingHorizontal: 16 },
  emptyActionBtn: {
    marginTop: spacing.xs,
    backgroundColor: colors.primaryContainer,
    paddingHorizontal: spacing.md,
    paddingVertical: 8,
    borderRadius: borderRadius.full,
  },
  emptyActionText: {
    ...typography.labelBold,
    color: colors.onPrimaryContainer,
    fontSize: 12,
  },
});
