import { useCallback, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import {
  AlertTriangle,
  ArrowLeft,
  CalendarDays,
  ChefHat,
  ChevronLeft,
  ChevronRight,
  FileText,
  Package,
} from 'lucide-react-native';
import { ScreenWrapper } from '../../components/navigation/ScreenWrapper';
import {
  Badge,
  Card,
  ErrorMessage,
  FadeInView,
  Icon,
  PressableScale,
  SkeletonBox,
  useToast,
} from '../../components/ui';
import type { BadgeVariant } from '../../components/ui';
import {
  borderRadius,
  fonts,
  shadows,
  spacing,
  tabularNums,
  typography,
} from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useReportesAgendaProduccion } from '../../lib/hooks/useReportes';
import { useCurrency } from '../../lib/currency';
import { hoyLocalISO } from '../../lib/utils/constants';
import {
  shareComandaCocinaPdf,
  type ComandaItemResumen,
} from '../../lib/pdf/orderPdf';

type ThemeColors = ReturnType<typeof useTheme>['colors'];
type VistaAgenda = 'semana' | 'dia';

interface AgendaItem {
  nombre_receta: string;
  cantidad: number;
}

interface AgendaPedido {
  id_pedido: number;
  cliente: string;
  estado_entrega: string;
  costo_total: number;
  items: AgendaItem[];
}

interface AgendaDia {
  fecha: string;
  pedidos: AgendaPedido[];
}

interface InsumoConsolidado {
  id_ingrediente: number;
  nombre_ing: string;
  unidad_medida: string;
  requerido: number;
  disponible: number;
  faltante: number;
  suficiente: boolean;
}

interface AgendaResponse {
  fecha_inicio?: string;
  fecha_fin?: string;
  total_pedidos?: number;
  dias?: AgendaDia[];
  insumos_consolidados?: InsumoConsolidado[];
}

export interface AgendaProduccionScreenProps {
  navigation: any;
}

const DIAS_SEMANA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
const MESES_CORTOS = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
];

const addDaysISO = (iso: string, delta: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const date = new Date(y, (m || 1) - 1, (d || 1) + delta);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

const formatFechaHumana = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  const date = new Date(y, m - 1, d);
  const hoy = hoyLocalISO(0);
  const manana = hoyLocalISO(1);
  const base = `${DIAS_SEMANA[date.getDay()]} ${d} ${MESES_CORTOS[m - 1]}`;
  if (iso === hoy) return `Hoy · ${base}`;
  if (iso === manana) return `Mañana · ${base}`;
  return base;
};

const formatRangoLabel = (inicio: string, fin: string, vista: VistaAgenda): string => {
  if (vista === 'dia' || inicio === fin) {
    return formatFechaHumana(inicio);
  }
  const [, m1, d1] = inicio.split('-').map(Number);
  const [, m2, d2] = fin.split('-').map(Number);
  if (!m1 || !d1 || !m2 || !d2) return `${inicio} – ${fin}`;
  if (m1 === m2) {
    return `${d1} – ${d2} ${MESES_CORTOS[m1 - 1]}`;
  }
  return `${d1} ${MESES_CORTOS[m1 - 1]} – ${d2} ${MESES_CORTOS[m2 - 1]}`;
};

const getBadgeVariant = (estado: string): BadgeVariant => {
  if (estado === 'En Cocina') return 'enCocina';
  if (estado === 'Listo') return 'listo';
  if (estado === 'Entregado') return 'entregado';
  return 'pendiente';
};

export const AgendaProduccionScreen = ({ navigation }: AgendaProduccionScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { format } = useCurrency();
  const { showToast } = useToast();

  const [vista, setVista] = useState<VistaAgenda>('semana');
  const [anchorDate, setAnchorDate] = useState<string>(() => hoyLocalISO(0));
  const [refreshing, setRefreshing] = useState(false);
  const [exportingPdf, setExportingPdf] = useState(false);

  const fechaInicio = anchorDate;
  const fechaFin = vista === 'semana' ? addDaysISO(anchorDate, 6) : anchorDate;
  const rangoLabel = useMemo(
    () => formatRangoLabel(fechaInicio, fechaFin, vista),
    [fechaInicio, fechaFin, vista],
  );

  const { data: rawAgenda, loading, error, refetch } = useReportesAgendaProduccion(
    fechaInicio,
    fechaFin,
  );
  const agenda = (rawAgenda || {}) as AgendaResponse;

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const handleShift = (dir: -1 | 1) => {
    const step = vista === 'semana' ? 7 : 1;
    setAnchorDate((prev) => addDaysISO(prev, dir * step));
  };

  const handleHoy = () => {
    setAnchorDate(hoyLocalISO(0));
  };

  const dias: AgendaDia[] = useMemo(
    () => (Array.isArray(agenda.dias) ? agenda.dias : []),
    [agenda.dias],
  );

  const insumosFaltantes: InsumoConsolidado[] = useMemo(() => {
    const list = Array.isArray(agenda.insumos_consolidados)
      ? agenda.insumos_consolidados
      : [];
    return list.filter((i) => !i.suficiente && i.faltante > 0);
  }, [agenda.insumos_consolidados]);

  const { totalPedidos, totalUnidades, itemsResumen, pedidosParaPdf } = useMemo(() => {
    const map = new Map<string, { cantidad: number; pedidosSet: Set<number> }>();
    const allPedidos: Array<{
      id_pedido: number;
      cliente_nombre: string;
      estado_entrega: string;
      detalles: AgendaItem[];
    }> = [];
    let unidades = 0;

    for (const dia of dias) {
      for (const ped of dia.pedidos || []) {
        const items = Array.isArray(ped.items) ? ped.items : [];
        allPedidos.push({
          id_pedido: ped.id_pedido,
          cliente_nombre: ped.cliente || 'Cliente general',
          estado_entrega: ped.estado_entrega || 'Por Preparar',
          detalles: items,
        });
        for (const item of items) {
          const qty = Number(item.cantidad) || 0;
          unidades += qty;
          const key = item.nombre_receta || 'Receta';
          const prev = map.get(key) || { cantidad: 0, pedidosSet: new Set<number>() };
          prev.cantidad += qty;
          prev.pedidosSet.add(ped.id_pedido);
          map.set(key, prev);
        }
      }
    }

    const resumen: ComandaItemResumen[] = [...map.entries()]
      .map(([nombre_receta, info]) => ({
        nombre_receta,
        cantidad: Math.round(info.cantidad * 100) / 100,
        pedidos_count: info.pedidosSet.size,
      }))
      .sort((a, b) => b.cantidad - a.cantidad);

    return {
      totalPedidos: allPedidos.length,
      totalUnidades: Math.round(unidades * 100) / 100,
      itemsResumen: resumen,
      pedidosParaPdf: allPedidos,
    };
  }, [dias]);

  const handleComandaPdf = async () => {
    if (pedidosParaPdf.length === 0) {
      showToast('No hay pedidos programados en este período para exportar.', 'info');
      return;
    }
    setExportingPdf(true);
    try {
      await shareComandaCocinaPdf(rangoLabel, itemsResumen, pedidosParaPdf);
    } catch (err: any) {
      showToast(
        err?.message || 'No se pudo generar la comanda PDF.',
        'error',
      );
    } finally {
      setExportingPdf(false);
    }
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
        {/* Encabezado */}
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
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Agenda de Producción</Text>
            <Text style={styles.subtitle}>{rangoLabel}</Text>
          </View>
          <PressableScale
            style={[styles.pdfBtn, exportingPdf && styles.btnDisabled]}
            onPress={handleComandaPdf}
            disabled={exportingPdf}
            accessibilityRole="button"
            accessibilityLabel="Exportar Comanda PDF"
          >
            {exportingPdf ? (
              <ActivityIndicator size="small" color={colors.onPrimaryContainer} />
            ) : (
              <Icon icon={FileText} size={16} color={colors.onPrimaryContainer} />
            )}
            <Text style={styles.pdfBtnText}>Comanda PDF</Text>
          </PressableScale>
        </View>

        {/* Controles de vista y navegación de fechas */}
        <View style={styles.controlsCard}>
          <View style={styles.modeRow}>
            {(['semana', 'dia'] as const).map((m) => {
              const active = vista === m;
              return (
                <PressableScale
                  key={m}
                  style={[styles.modePill, active && styles.modePillActive]}
                  onPress={() => setVista(m)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.modeText, active && styles.modeTextActive]}>
                    {m === 'semana' ? 'Vista Semanal' : 'Vista Diaria'}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          <View style={styles.navRow}>
            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => handleShift(-1)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Período anterior"
            >
              <Icon icon={ChevronLeft} size={18} color={colors.onSurface} />
              <Text style={styles.navBtnText}>Anterior</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.todayBtn}
              onPress={handleHoy}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Ir a hoy"
            >
              <Icon icon={CalendarDays} size={16} color={colors.onPrimaryContainer} />
              <Text style={styles.todayBtnText}>Hoy</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navBtn}
              onPress={() => handleShift(1)}
              activeOpacity={0.75}
              accessibilityRole="button"
              accessibilityLabel="Período siguiente"
            >
              <Text style={styles.navBtnText}>Siguiente</Text>
              <Icon icon={ChevronRight} size={18} color={colors.onSurface} />
            </TouchableOpacity>
          </View>
        </View>

        {/* KPIs de carga de cocina */}
        <View style={styles.kpiRow}>
          <Card style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Icon icon={ChefHat} size={18} color={colors.primary} />
            </View>
            <Text style={styles.kpiValue}>{totalPedidos}</Text>
            <Text style={styles.kpiLabel}>
              {totalPedidos === 1 ? 'Pedido activo' : 'Pedidos activos'}
            </Text>
          </Card>

          <Card style={styles.kpiCard}>
            <View style={styles.kpiIconWrap}>
              <Icon icon={Package} size={18} color={colors.primary} />
            </View>
            <Text style={styles.kpiValue}>{totalUnidades}</Text>
            <Text style={styles.kpiLabel}>Unidades a producir</Text>
          </Card>
        </View>

        {/* Alerta de insumos faltantes */}
        {insumosFaltantes.length > 0 ? (
          <View style={styles.alertBanner}>
            <Icon icon={AlertTriangle} size={20} color={colors.onErrorContainer} />
            <View style={styles.alertTextWrap}>
              <Text style={styles.alertTitle}>
                Faltan {insumosFaltantes.length}{' '}
                {insumosFaltantes.length === 1 ? 'insumo' : 'insumos'} para esta agenda
              </Text>
              <Text style={styles.alertSub} numberOfLines={3}>
                {insumosFaltantes
                  .slice(0, 4)
                  .map((i) => `${i.nombre_ing} (-${i.faltante} ${i.unidad_medida})`)
                  .join(' · ')}
              </Text>
            </View>
          </View>
        ) : null}

        {/* Consolidado de recetas a hornear */}
        {!loading && itemsResumen.length > 0 ? (
          <Card style={styles.summaryCard}>
            <Text style={styles.sectionTitle}>Consolidado de Cocina</Text>
            {itemsResumen.map((item, idx) => (
              <View
                key={item.nombre_receta}
                style={[
                  styles.summaryRow,
                  idx < itemsResumen.length - 1 && styles.summaryRowBorder,
                ]}
              >
                <Text style={styles.summaryName} numberOfLines={1}>
                  {item.nombre_receta}
                </Text>
                <View style={styles.summaryMeta}>
                  <Text style={styles.summaryQty}>{item.cantidad} uds</Text>
                  <Text style={styles.summaryOrders}>
                    {item.pedidos_count}{' '}
                    {item.pedidos_count === 1 ? 'ped.' : 'peds.'}
                  </Text>
                </View>
              </View>
            ))}
          </Card>
        ) : null}

        {loading && !refreshing ? (
          <View style={styles.skeletonList}>
            <SkeletonBox height={132} radius={borderRadius.xl} />
            <SkeletonBox height={132} radius={borderRadius.xl} />
          </View>
        ) : error ? (
          <ErrorMessage message={error} />
        ) : dias.length === 0 ? (
          <FadeInView style={styles.emptyCard}>
            <Icon icon={CalendarDays} size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Agenda despejada</Text>
            <Text style={styles.emptyText}>
              No hay pedidos por preparar ni en cocina para {rangoLabel}.
            </Text>
          </FadeInView>
        ) : (
          dias.map((dia, diaIdx) => {
            const pedidosDia = Array.isArray(dia.pedidos) ? dia.pedidos : [];
            const unidadesDia = pedidosDia.reduce(
              (acc, p) =>
                acc +
                (p.items || []).reduce((s, it) => s + (Number(it.cantidad) || 0), 0),
              0,
            );
            return (
              <FadeInView key={dia.fecha} delay={Math.min(120, diaIdx * 30)}>
                <View style={styles.dayBlock}>
                  <View style={styles.dayHeader}>
                    <Text style={styles.dayTitle}>{formatFechaHumana(dia.fecha)}</Text>
                    <View style={styles.dayLoadPill}>
                      <Text style={styles.dayLoadText}>
                        {pedidosDia.length}{' '}
                        {pedidosDia.length === 1 ? 'pedido' : 'pedidos'} ·{' '}
                        {Math.round(unidadesDia * 100) / 100} uds
                      </Text>
                    </View>
                  </View>

                  {pedidosDia.map((ped) => {
                    const itemsPed = Array.isArray(ped.items) ? ped.items : [];
                    const udsPed = itemsPed.reduce(
                      (s, it) => s + (Number(it.cantidad) || 0),
                      0,
                    );
                    return (
                      <PressableScale
                        key={ped.id_pedido}
                        style={styles.orderCard}
                        onPress={() =>
                          navigation.navigate('DetallePedido', {
                            pedidoId: ped.id_pedido,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Abrir pedido ${ped.id_pedido} de ${ped.cliente}`}
                      >
                        <View style={styles.orderTop}>
                          <View style={styles.orderTopLeft}>
                            <Text style={styles.orderId}>#{ped.id_pedido}</Text>
                            <Badge
                              label={ped.estado_entrega || 'Por Preparar'}
                              variant={getBadgeVariant(ped.estado_entrega)}
                              dot
                            />
                          </View>
                          <View style={styles.orderTopRight}>
                            <Text style={styles.orderTotal}>
                              {format(ped.costo_total || 0)}
                            </Text>
                            <Icon
                              icon={ChevronRight}
                              size={16}
                              color={colors.onSurfaceVariant}
                            />
                          </View>
                        </View>

                        <Text style={styles.orderClient} numberOfLines={1}>
                          {ped.cliente || 'Cliente general'}
                        </Text>

                        <View style={styles.itemsBox}>
                          {itemsPed.length > 0 ? (
                            itemsPed.map((it, i) => (
                              <Text
                                key={`${ped.id_pedido}-${i}`}
                                style={styles.itemLine}
                                numberOfLines={1}
                              >
                                {it.cantidad}× {it.nombre_receta}
                              </Text>
                            ))
                          ) : (
                            <Text style={styles.itemLine}>Sin detalle de recetas</Text>
                          )}
                        </View>

                        <Text style={styles.orderUnitsMeta}>
                          Carga: {Math.round(udsPed * 100) / 100}{' '}
                          {udsPed === 1 ? 'unidad' : 'unidades'}
                        </Text>
                      </PressableScale>
                    );
                  })}
                </View>
              </FadeInView>
            );
          })
        )}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 48, gap: spacing.sm },
    headerRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: spacing.sm,
      paddingTop: 4,
    },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: 'center',
      alignItems: 'center',
    },
    headerTextWrap: { flex: 1 },
    title: { ...typography.headlineMd, fontSize: 19, color: colors.onSurface },
    subtitle: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
      marginTop: 1,
    },
    pdfBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 12,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    pdfBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 12.5,
    },
    btnDisabled: { opacity: 0.6 },
    controlsCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.sm,
      gap: spacing.sm,
      ...(isDark ? {} : shadows.sm),
    },
    modeRow: {
      flexDirection: 'row',
      gap: 8,
    },
    modePill: {
      flex: 1,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: 12,
    },
    modePillActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    modeText: {
      ...typography.labelCaption,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    modeTextActive: {
      fontFamily: fonts.interBold,
      color: colors.onPrimaryContainer,
    },
    navRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
    },
    navBtn: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 4,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      paddingHorizontal: 10,
    },
    navBtnText: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 12.5,
    },
    todayBtn: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 16,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    todayBtnText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 12.5,
    },
    kpiRow: {
      flexDirection: 'row',
      gap: spacing.sm,
    },
    kpiCard: {
      flex: 1,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      gap: 4,
    },
    kpiIconWrap: {
      width: 34,
      height: 34,
      borderRadius: borderRadius.md,
      backgroundColor: colors.pillBg,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: 4,
    },
    kpiValue: {
      ...typography.valueDisplay,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 22,
    },
    kpiLabel: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    alertBanner: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: 10,
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
    },
    alertTextWrap: { flex: 1, gap: 2 },
    alertTitle: {
      ...typography.labelBold,
      color: colors.onErrorContainer,
      fontSize: 13,
    },
    alertSub: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontSize: 12,
    },
    summaryCard: {
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      gap: 6,
    },
    sectionTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: 'uppercase',
      marginBottom: 4,
    },
    summaryRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingVertical: 8,
      gap: 10,
    },
    summaryRowBorder: {
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    summaryName: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      flex: 1,
    },
    summaryMeta: {
      alignItems: 'flex-end',
    },
    summaryQty: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13.5,
    },
    summaryOrders: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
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
      gap: 8,
    },
    emptyTitle: { ...typography.titleSm, color: colors.onSurface, fontSize: 16 },
    emptyText: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      textAlign: 'center',
    },
    dayBlock: {
      gap: 8,
    },
    dayHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
      paddingHorizontal: 2,
      marginTop: 4,
    },
    dayTitle: {
      ...typography.titleSm,
      color: colors.onSurface,
      fontSize: 15,
    },
    dayLoadPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
      backgroundColor: colors.pillBg,
    },
    dayLoadText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.primary,
      fontSize: 11.5,
    },
    orderCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      gap: 8,
      ...(isDark ? {} : shadows.sm),
    },
    orderTop: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 8,
    },
    orderTopLeft: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 8,
      flexWrap: 'wrap',
      flex: 1,
    },
    orderTopRight: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
    },
    orderId: {
      ...typography.titleSm,
      ...tabularNums,
      color: colors.primary,
      fontSize: 15,
    },
    orderTotal: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13.5,
    },
    orderClient: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      fontSize: 14,
    },
    itemsBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 10,
      gap: 4,
    },
    itemLine: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12.5,
    },
    orderUnitsMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
  });
