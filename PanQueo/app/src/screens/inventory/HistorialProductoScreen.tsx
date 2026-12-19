import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from 'react-native';
import { ArrowLeft, ArrowUp, ArrowDown, Calendar } from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import { Card, Loading, ErrorMessage, Icon } from '../../components/ui';
import { fonts, typography, spacing, borderRadius, tabularNums } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useIngredienteById, useInfiniteMovimientos } from '../../lib/hooks/useInventario';
import { useCurrency } from '../../lib/currency';
import { hoyLocalISO, parseFechaLocal } from '../../lib/utils/constants';

type ThemeColors = ReturnType<typeof useTheme>['colors'];

interface LoteHistorialItem {
  id_lote: number;
  cantidad_actual: number | string;
  cantidad_inicial: number | string;
  precio_compra_unitario?: number | string | null;
  fecha_ingreso?: string;
  fecha_venc?: string;
}

interface MovimientoHistorialItem {
  id_movimiento?: number;
  tipo?: string;
  cantidad_delta?: number | string;
  motivo?: string | null;
  stock_resultante?: number | string | null;
  created_at?: string;
  Usuario?: {
    nombre?: string;
    correo?: string;
  } | null;
}

export interface HistorialProductoScreenProps {
  navigation: any;
  route?: any;
}

const DATE_RANGES = [
  { key: 'todos', label: 'Todos' },
  { key: 'hoy', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: '30d', label: '30 días' },
] as const;
type DateRangeKey = (typeof DATE_RANGES)[number]['key'];

const TIPO_FILTERS = [
  { key: '', label: 'Todos los tipos' },
  { key: 'compra', label: 'Compra' },
  { key: 'consumo_pedido', label: 'Consumo' },
  { key: 'ajuste', label: 'Ajuste' },
  { key: 'reversa_cancelacion', label: 'Reversa' },
  { key: 'merma_produccion', label: 'Merma' },
] as const;

export const HistorialProductoScreen = ({ navigation, route }: HistorialProductoScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const ingredienteId = route?.params?.ingredienteId;
  const { format } = useCurrency();

  const [dateRange, setDateRange] = useState<DateRangeKey>('todos');
  const [tipoFilter, setTipoFilter] = useState<string>('');

  const dateFilterParams = useMemo(() => {
    const hoy = hoyLocalISO(0);
    if (dateRange === 'hoy') return { fecha_desde: hoy, fecha_hasta: hoy };
    if (dateRange === '7d') return { fecha_desde: hoyLocalISO(-7), fecha_hasta: hoy };
    if (dateRange === '30d') return { fecha_desde: hoyLocalISO(-30), fecha_hasta: hoy };
    return {};
  }, [dateRange]);

  const { data: ingrediente, loading, error } = useIngredienteById(ingredienteId);
  const {
    movimientos: rawMovimientos,
    total: totalMovimientos,
    loading: loadingMovs,
    isFetchingNextPage,
    hasNextPage,
    fetchNextPage,
  } = useInfiniteMovimientos({
    id_ingrediente: ingredienteId ? Number(ingredienteId) : undefined,
    ...dateFilterParams,
    tipo: tipoFilter || undefined,
    limit: 20,
  });
  const movimientos: MovimientoHistorialItem[] = Array.isArray(rawMovimientos)
    ? rawMovimientos
    : [];

  if (!ingredienteId) {
    return (
      <ScreenWrapper>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>Historial y Lotes</Text>
          <View style={styles.headerSpacer} />
        </View>
        <Text style={styles.emptyText}>Selecciona un ingrediente</Text>
      </ScreenWrapper>
    );
  }

  if (loading) {
    return (
      <ScreenWrapper>
        <Loading />
      </ScreenWrapper>
    );
  }

  if (error || !ingrediente) {
    return (
      <ScreenWrapper>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>Historial y Lotes</Text>
          <View style={styles.headerSpacer} />
        </View>
        <ErrorMessage message={error || 'Ingrediente no encontrado'} />
      </ScreenWrapper>
    );
  }

  const lotes: LoteHistorialItem[] = Array.isArray(ingrediente.LoteIngredientes)
    ? ingrediente.LoteIngredientes
    : [];
  const stockActual = parseFloat(String(ingrediente.stock_actual ?? 0));
  const stockMinimo = parseFloat(String(ingrediente.stock_minimo ?? 0));
  const unit = ingrediente.unidad_medida || '';

  const loteStatus = (lote: LoteHistorialItem) => {
    const cantidad = parseFloat(String(lote.cantidad_actual || 0));
    if (cantidad <= 0) {
      return { label: 'Agotado', bg: colors.surfaceContainerHigh, text: colors.onSurfaceVariant };
    }
    const fechaVencLocal = parseFechaLocal(lote.fecha_venc);
    const diasRestantes = fechaVencLocal
      ? Math.ceil((fechaVencLocal.getTime() - Date.now()) / 86400000)
      : 999;
    if (diasRestantes <= 0) {
      return { label: 'Vencido', bg: colors.metricBg2, text: colors.metricText2 };
    }
    if (diasRestantes <= 7) {
      return { label: `Vence en ${diasRestantes}d`, bg: colors.metricBg1, text: colors.metricText1 };
    }
    return { label: 'Disponible', bg: colors.metricBg4, text: colors.metricText4 };
  };

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>Historial y Lotes</Text>
          <View style={styles.headerSpacer} />
        </View>

        <Card variant="elevated" style={styles.resumeCard}>
          <Text style={styles.productName}>{ingrediente.nombre_ing}</Text>
          <View style={styles.statsRow}>
            <View style={styles.stat}>
              <Text style={[styles.statValue, stockActual <= stockMinimo && { color: colors.error }]}>
                {stockActual} {unit}
              </Text>
              <Text style={styles.statLabel}>Stock actual</Text>
            </View>
            <View style={styles.statDivider} />
            <View style={styles.stat}>
              <Text style={styles.statValue}>{stockMinimo} {unit}</Text>
              <Text style={styles.statLabel}>Stock mínimo</Text>
            </View>
          </View>
        </Card>

        <Text style={styles.sectionTitle}>Lotes registrados (FEFO)</Text>
        {lotes.length === 0 && (
          <Text style={styles.emptyText}>No hay lotes registrados para este ingrediente.</Text>
        )}
        {lotes.map((lote) => {
          const st = loteStatus(lote);
          return (
            <Card key={lote.id_lote} variant="border" style={styles.movCard}>
              <View style={styles.movHeader}>
                <View style={styles.typeBadge}>
                  <Text style={styles.typeText}>Lote #{lote.id_lote}</Text>
                </View>
                <View style={[styles.statusPill, { backgroundColor: st.bg }]}>
                  <Text style={[styles.statusPillText, { color: st.text }]}>{st.label}</Text>
                </View>
              </View>
              <Text style={styles.movFrom}>
                {parseFloat(String(lote.cantidad_actual))} de {parseFloat(String(lote.cantidad_inicial))} {unit} disponibles
                {parseFloat(String(lote.precio_compra_unitario ?? 0)) > 0
                  ? ` · Costo: ${format(parseFloat(String(lote.precio_compra_unitario)))} / ${unit}`
                  : ''}
              </Text>
              <View style={styles.movFooter}>
                <Text style={styles.movDate}>Ingreso: {String(lote.fecha_ingreso || '').slice(0, 10)}</Text>
                <Text style={styles.movUser}>Vence: {String(lote.fecha_venc || '').slice(0, 10)}</Text>
              </View>
            </Card>
          );
        })}

        <View style={styles.sectionHeaderRow}>
          <Text style={styles.sectionTitle}>Bitácora de Movimientos</Text>
          {totalMovimientos > 0 ? (
            <Text style={styles.sectionCount}>
              {movimientos.length} / {totalMovimientos}
            </Text>
          ) : null}
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          {DATE_RANGES.map((r) => {
            const active = dateRange === r.key;
            return (
              <TouchableOpacity
                key={r.key}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setDateRange(r.key)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Icon
                  icon={Calendar}
                  size={13}
                  color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
                />
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {r.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterPillsRow}
        >
          {TIPO_FILTERS.map((t) => {
            const active = tipoFilter === t.key;
            return (
              <TouchableOpacity
                key={t.key || 'all'}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => setTipoFilter(t.key)}
                activeOpacity={0.75}
                accessibilityRole="tab"
                accessibilityState={{ selected: active }}
              >
                <Text style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                  {t.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {loadingMovs ? (
          <Text style={styles.emptyText}>Cargando movimientos...</Text>
        ) : movimientos.length === 0 ? (
          <Text style={styles.emptyText}>No hay movimientos registrados para este filtro.</Text>
        ) : (
          <>
            {movimientos.map((m, idx) => {
              const delta = parseFloat(String(m.cantidad_delta || 0));
              const esPositivo = delta >= 0;
              const deltaLabel = `${esPositivo ? '+' : ''}${delta} ${unit}`.trim();
              const usuarioNombre = m.Usuario?.nombre || m.Usuario?.correo || 'Sistema';
              const fechaMov = m.created_at ? String(m.created_at).slice(0, 16).replace('T', ' ') : '—';
              return (
                <Card key={m.id_movimiento || idx} variant="border" style={styles.movCard}>
                  <View style={styles.movHeader}>
                    <View style={styles.bitTipoRow}>
                      <Icon
                        icon={esPositivo ? ArrowUp : ArrowDown}
                        size={16}
                        color={esPositivo ? colors.tertiary : colors.error}
                      />
                      <Text style={styles.bitTipoText}>{m.tipo || 'MOVIMIENTO'}</Text>
                    </View>
                    <Text
                      style={[
                        styles.bitDelta,
                        { color: esPositivo ? colors.tertiary : colors.error },
                      ]}
                    >
                      {deltaLabel}
                    </Text>
                  </View>
                  {m.motivo ? <Text style={styles.movFrom}>{m.motivo}</Text> : null}
                  <View style={styles.movFooter}>
                    <Text style={styles.movDate}>
                      {usuarioNombre}
                      {m.stock_resultante !== undefined && m.stock_resultante !== null
                        ? ` · Stock: ${parseFloat(String(m.stock_resultante))} ${unit}`
                        : ''}
                    </Text>
                    <Text style={styles.movUser}>{fechaMov}</Text>
                  </View>
                </Card>
              );
            })}

            {hasNextPage ? (
              <TouchableOpacity
                style={[styles.loadMoreBtn, isFetchingNextPage && { opacity: 0.65 }]}
                onPress={() => fetchNextPage()}
                disabled={isFetchingNextPage}
                activeOpacity={0.75}
                accessibilityRole="button"
                accessibilityLabel="Cargar más movimientos"
              >
                {isFetchingNextPage ? (
                  <ActivityIndicator size="small" color={colors.primary} />
                ) : null}
                <Text style={styles.loadMoreText}>
                  {isFetchingNextPage ? 'Cargando más...' : 'Cargar más'}
                </Text>
              </TouchableOpacity>
            ) : null}
          </>
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingTop: 4,
      marginBottom: spacing.xs,
    },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerSpacer: { width: 44 },
    title: { ...typography.titleSm, color: colors.onSurface },
    resumeCard: {
      padding: spacing.md,
      alignItems: 'center',
      borderRadius: borderRadius.xl,
    },
    productName: { ...typography.titleSm, color: colors.onSurface, marginBottom: spacing.md },
    statsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
    stat: { alignItems: 'center', paddingHorizontal: spacing.lg },
    statValue: { ...typography.valueDisplay, ...tabularNums, color: colors.primary },
    statLabel: { ...typography.metadata, color: colors.onSurfaceVariant },
    statDivider: { width: 1, height: 32, backgroundColor: colors.borderWarm },
    sectionTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: 'uppercase',
      marginTop: spacing.xs,
    },
    movCard: { padding: spacing.md, borderRadius: borderRadius.xl },
    movHeader: {
      flexDirection: 'row',
      justifyContent: 'space-between',
      alignItems: 'center',
      marginBottom: spacing.xs,
    },
    typeBadge: {
      backgroundColor: colors.primaryContainer,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: borderRadius.full,
    },
    typeText: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    statusPill: {
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    statusPillText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      fontSize: 11,
      textTransform: 'uppercase',
    },
    movFrom: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.xs,
    },
    movFooter: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.base },
    movDate: { ...typography.metadata, ...tabularNums, color: colors.onSurfaceVariant },
    movUser: { ...typography.metadata, ...tabularNums, color: colors.onSurfaceVariant },
    emptyText: {
      ...typography.bodyMd,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
      paddingVertical: spacing.lg,
    },
    bitTipoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.base },
    bitTipoText: { ...typography.labelBold, color: colors.onSurface, fontSize: 12 },
    bitDelta: { ...typography.labelBold, ...tabularNums, fontSize: 13 },
    sectionHeaderRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      marginTop: spacing.xs,
    },
    sectionCount: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    filterPillsRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    filterPill: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    filterPillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    filterPillText: {
      ...typography.labelCaption,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
      fontSize: 12.5,
    },
    filterPillTextActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    loadMoreBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    loadMoreText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
    },
  });
