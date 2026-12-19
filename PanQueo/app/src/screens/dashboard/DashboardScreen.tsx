import { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
} from "react-native";
import {
  ClipboardList,
  AlertTriangle,
  Wallet,
  CalendarCheck2,
  ShoppingCart,
  PlusSquare,
  CalendarDays,
  Receipt,
  BarChart3,
  Calculator,
  ChefHat,
  ArrowRight,
  CheckCircle2,
  BellRing,
  BadgeCheck,
  Clock,
  Package,
} from "lucide-react-native";
import { useFocusEffect } from "@react-navigation/native";
import { BarChart } from "react-native-gifted-charts";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Badge, Icon, PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import type { LucideIcon } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useAuth } from "../../auth/AuthContext";
import { usePedidos } from "../../lib/hooks/usePedidos";
import { useAlertasInventario, useInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import { hoyLocalISO } from "../../lib/utils/constants";
import { CalculadoraModal } from "../recipes/CalculadoraModal";
import { RegistrarLoteModal } from "../inventory/RegistrarLoteModal";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type BadgeVariant =
  | "success"
  | "warning"
  | "critical"
  | "info"
  | "default"
  | "pendiente"
  | "enCocina"
  | "listo"
  | "entregado";

interface ScreenProps {
  navigation: any;
  route?: any;
}

interface ClienteResumen {
  id_cliente?: number;
  nombre?: string;
  apellido?: string;
}

interface PedidoItem {
  id_pedido: number;
  estado_entrega: string;
  estado_pago?: string;
  fecha_entrega?: string | null;
  costo_total?: number | string | null;
  monto_abonado?: number | string | null;
  Cliente?: ClienteResumen | null;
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
  stock_minimo?: number | string;
  stockMinimo?: number | string;
}

interface AlertasInventarioResponse {
  proximosAVencer?: AlertaVencimientoItem[];
  stockBajo?: AlertaStockBajoItem[];
}

interface KpiCardItem {
  label: string;
  value: string;
  caption: string;
  captionColor: string;
  valueColor: string;
  iconBg: string;
  iconColor: string;
  iconName: LucideIcon;
  onPress: () => void;
}

interface QuickActionItem {
  key: string;
  label: string;
  icon: LucideIcon;
  primary?: boolean;
  onPress: () => void;
}

interface ChartBarItem {
  estado: string;
  cantidad: number;
  monto: number;
  color: string;
  textColor: string;
  pct: number;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const formatFechaEspanol = (): string => {
  try {
    const formatted = new Intl.DateTimeFormat("es-VE", {
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(new Date());
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  } catch {
    return hoyLocalISO();
  }
};

const ORDER_STATE_BADGE: Record<string, BadgeVariant> = {
  "Por Preparar": "pendiente",
  Pendiente: "pendiente",
  "En Cocina": "enCocina",
  Listo: "listo",
  Entregado: "entregado",
};

export const DashboardScreen = ({ navigation }: ScreenProps) => {
  const { user } = useAuth();
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { data: rawPedidos, loading: loadingPedidos, refetch } = usePedidos();
  const {
    data: rawAlertas,
    loading: loadingAlertas,
    refetch: refetchAlertas,
  } = useAlertasInventario();
  const { data: rawIngredientes, refetch: refetchInventario } = useInventario();
  const { format } = useCurrency();

  const [showCalculadora, setShowCalculadora] = useState(false);
  const [showLoteModal, setShowLoteModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [chartWidth, setChartWidth] = useState(0);

  const ingredientes = Array.isArray(rawIngredientes)
    ? rawIngredientes
    : (rawIngredientes as { ingredientes?: any[] } | null)?.ingredientes || [];

  const rolUsuario = String(user?.rol || "").toLowerCase();
  const isAdmin = rolUsuario === "admin" || rolUsuario === "desarrollador";

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([refetch(), refetchAlertas(), refetchInventario()]);
    } finally {
      setRefreshing(false);
    }
  }, [refetch, refetchAlertas, refetchInventario]);

  useFocusEffect(
    useCallback(() => {
      refetch();
      refetchAlertas();
    }, [refetch, refetchAlertas]),
  );

  const pedidos: PedidoItem[] = Array.isArray(rawPedidos)
    ? rawPedidos
    : (rawPedidos as { pedidos?: PedidoItem[] } | null)?.pedidos || [];
  const alertasData = (rawAlertas || {}) as AlertasInventarioResponse;
  const proxVencerList: AlertaVencimientoItem[] = Array.isArray(alertasData.proximosAVencer)
    ? alertasData.proximosAVencer
    : [];
  const stockBajoList: AlertaStockBajoItem[] = Array.isArray(alertasData.stockBajo)
    ? alertasData.stockBajo
    : [];
  const topVenc = proxVencerList.slice(0, 3);
  const topStock = stockBajoList.slice(0, 3);
  const fechaHoyLabel = useMemo(() => formatFechaEspanol(), []);
  const hoyLocal = hoyLocalISO();

  const stats = useMemo(() => {
    const activos = pedidos.filter(
      (p) => p.estado_entrega !== "Entregado" && p.estado_entrega !== "Cancelado",
    );
    const enCocina = pedidos.filter((p) => p.estado_entrega === "En Cocina").length;
    const entregaHoy = pedidos.filter(
      (p) =>
        p.estado_entrega !== "Cancelado" &&
        (p.fecha_entrega || "").slice(0, 10) === hoyLocal,
    ).length;
    const porCobrar = pedidos
      .filter((p) => p.estado_pago !== "Pagado" && p.estado_entrega !== "Cancelado")
      .reduce(
        (sum, p) =>
          sum + Math.max(0, toNum(p.costo_total) - toNum(p.monto_abonado)),
        0,
      );
    const produccionActiva = activos.filter((p) =>
      ["Por Preparar", "En Cocina", "Listo"].includes(p.estado_entrega),
    );
    return {
      activosCount: activos.length,
      enCocina,
      entregaHoy,
      porCobrar,
      produccionActiva,
    };
  }, [pedidos, hoyLocal]);

  const chartData = useMemo<{ items: ChartBarItem[]; total: number }>(() => {
    const states = [
      { key: "Por Preparar", color: colors.primaryContainer, textColor: colors.pendiente },
      { key: "En Cocina", color: colors.enCocina, textColor: colors.enCocina },
      { key: "Listo", color: colors.listo, textColor: colors.listo },
      { key: "Entregado", color: colors.primary, textColor: colors.primary },
    ];
    const counts = states.map((s) => {
      const subset = pedidos.filter((p) => p.estado_entrega === s.key);
      const monto = subset.reduce((sum, p) => sum + toNum(p.costo_total), 0);
      return {
        estado: s.key,
        cantidad: subset.length,
        monto,
        color: s.color,
        textColor: s.textColor,
      };
    });
    const maxCount = Math.max(1, ...counts.map((c) => c.cantidad));
    return {
      items: counts.map((c) => ({
        ...c,
        pct: c.cantidad > 0 ? Math.max(8, Math.round((c.cantidad / maxCount) * 100)) : 0,
      })),
      total: counts.reduce((s, c) => s + c.cantidad, 0),
    };
  }, [pedidos, colors]);

  const kpis: KpiCardItem[] = [
    {
      label: "PEDIDOS ACTIVOS",
      value: loadingPedidos ? "—" : String(stats.activosCount),
      caption: `${stats.enCocina} en cocina`,
      captionColor: colors.primary,
      valueColor: colors.onSurface,
      iconBg: colors.metricBg1,
      iconColor: colors.metricText1,
      iconName: ClipboardList,
      onPress: () => navigation.navigate("Pedidos"),
    },
    {
      label: "STOCK BAJO",
      value: loadingAlertas ? "—" : String(stockBajoList.length),
      caption: `${proxVencerList.length} lotes por vencer`,
      captionColor: colors.onSurfaceVariant,
      valueColor: colors.error,
      iconBg: colors.errorContainer,
      iconColor: colors.onErrorContainer,
      iconName: AlertTriangle,
      onPress: () => navigation.navigate("Notificaciones"),
    },
    {
      label: "POR COBRAR",
      value: loadingPedidos ? "—" : format(stats.porCobrar),
      caption: "Saldo pendiente",
      captionColor: colors.onSurfaceVariant,
      valueColor: colors.onSurface,
      iconBg: colors.metricBg3,
      iconColor: colors.metricText3,
      iconName: Wallet,
      onPress: () => navigation.navigate("Pedidos"),
    },
    {
      label: "ENTREGA HOY",
      value: loadingPedidos ? "—" : String(stats.entregaHoy),
      caption: "Programados hoy",
      captionColor: colors.onSurfaceVariant,
      valueColor: colors.tertiary,
      iconBg: colors.metricBg4,
      iconColor: colors.metricText4,
      iconName: CalendarCheck2,
      onPress: () => navigation.navigate("Pedidos"),
    },
  ];

  const quickActions: QuickActionItem[] = [
    {
      key: "nuevo-pedido",
      label: "Nuevo Pedido",
      icon: ShoppingCart,
      primary: true,
      onPress: () => navigation.navigate("NuevoPedido"),
    },
    {
      key: "lote",
      label: "Lote",
      icon: PlusSquare,
      onPress: () => setShowLoteModal(true),
    },
    {
      key: "agenda",
      label: "Agenda",
      icon: CalendarDays,
      onPress: () => navigation.navigate("Reportes", { initialTab: "agenda" }),
    },
    ...(isAdmin
      ? [
          {
            key: "cierre",
            label: "Cierre Caja",
            icon: Receipt,
            onPress: () => navigation.navigate("Reportes", { initialTab: "cierre" }),
          },
        ]
      : [
          {
            key: "reportes",
            label: "Reportes",
            icon: BarChart3,
            onPress: () => navigation.navigate("Reportes"),
          },
        ]),
    {
      key: "calculadora",
      label: "Calculadora",
      icon: Calculator,
      onPress: () => setShowCalculadora(true),
    },
  ];

  return (
    <ScreenWrapper edges={[]}>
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
        {/* Hero limpio: saludo + fecha en español */}
        <FadeInView style={styles.heroRow}>
          <View style={styles.heroTextCol}>
            <Text style={styles.greetingText}>
              {user?.nombre ? `¡Hola, ${user.nombre}!` : "¡Hola!"}
            </Text>
            <Text style={styles.greetingDate}>{fechaHoyLabel}</Text>
          </View>
          <PressableScale
            style={styles.heroCta}
            onPress={() => navigation.navigate("Pedidos")}
            accessibilityRole="button"
            accessibilityLabel="Gestionar pedidos"
          >
            <Icon icon={ChefHat} size={16} color={colors.onPrimaryContainer} />
            <Text style={styles.heroCtaText}>Pedidos</Text>
          </PressableScale>
        </FadeInView>

        {/* Tira horizontal scrollable de acciones rápidas */}
        <FadeInView delay={30}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.quickStrip}
          >
            {quickActions.map((act) => (
              <PressableScale
                key={act.key}
                style={[styles.quickChip, act.primary && styles.quickChipPrimary]}
                onPress={act.onPress}
                accessibilityRole="button"
                accessibilityLabel={act.label}
              >
                <Icon
                  icon={act.icon}
                  size={18}
                  color={act.primary ? colors.onPrimaryContainer : colors.primary}
                />
                <Text
                  style={[
                    styles.quickChipText,
                    act.primary && styles.quickChipPrimaryText,
                  ]}
                >
                  {act.label}
                </Text>
              </PressableScale>
            ))}
          </ScrollView>
        </FadeInView>

        {/* Grid 2x2 de KPIs estilo web-app */}
        <FadeInView delay={60} style={styles.kpiGrid}>
          {kpis.map((k) => (
            <PressableScale
              key={k.label}
              style={styles.kpiCard}
              onPress={k.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${k.label}: ${k.value}`}
            >
              <View style={styles.kpiTopRow}>
                <Text style={styles.kpiLabel} numberOfLines={1}>
                  {k.label}
                </Text>
                <View style={[styles.kpiIconBox, { backgroundColor: k.iconBg }]}>
                  <Icon icon={k.iconName} size={17} color={k.iconColor} />
                </View>
              </View>
              <Text
                style={[styles.kpiValue, { color: k.valueColor }]}
                numberOfLines={2}
                adjustsFontSizeToFit
              >
                {k.value}
              </Text>
              <Text style={[styles.kpiCaption, { color: k.captionColor }]} numberOfLines={1}>
                {k.caption}
              </Text>
            </PressableScale>
          ))}
        </FadeInView>

        {/* Gráfico real de barras de distribución de pedidos e ingresos */}
        <FadeInView delay={90} style={styles.surfaceCard}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <Text style={styles.cardTitle}>Distribución de pedidos</Text>
              <Text style={styles.cardSub}>Volumen e ingresos por estado actual</Text>
            </View>
            <View style={styles.totalPill}>
              <Text style={styles.totalPillText}>{chartData.total} total</Text>
            </View>
          </View>

          {chartData.total === 0 ? (
            <View style={styles.emptyBox}>
              <Icon icon={BarChart3} size={28} color={colors.outline} />
              <Text style={styles.emptyBoxTitle}>Sin datos de pedidos</Text>
              <Text style={styles.emptyBoxDesc}>
                Crea un pedido para visualizar la distribución e ingresos.
              </Text>
            </View>
          ) : (
            <View
              style={styles.chartWrap}
              onLayout={(e) => {
                const w = Math.floor(e.nativeEvent.layout.width);
                if (w > 0 && w !== chartWidth) setChartWidth(w);
              }}
            >
              <BarChart
                data={chartData.items.map((item) => ({
                  value: item.cantidad,
                  label:
                    item.estado === "Por Preparar"
                      ? "Preparar"
                      : item.estado === "En Cocina"
                        ? "Cocina"
                        : item.estado,
                  frontColor: item.color,
                  topLabelComponent: () => (
                    <Text style={[styles.chartTopVal, { color: item.textColor }]}>
                      {item.cantidad}
                    </Text>
                  ),
                }))}
                width={Math.max(180, (chartWidth || 280) - 36)}
                height={138}
                barWidth={30}
                spacing={Math.max(14, Math.floor(((chartWidth || 280) - 180) / 4))}
                barBorderRadius={8}
                barBorderBottomLeftRadius={2}
                barBorderBottomRightRadius={2}
                noOfSections={3}
                maxValue={Math.max(3, ...chartData.items.map((i) => i.cantidad))}
                yAxisThickness={0}
                xAxisThickness={1}
                xAxisColor={colors.borderWarm}
                rulesColor={colors.borderWarm}
                rulesType="dashed"
                yAxisTextStyle={styles.chartAxisText}
                xAxisLabelTextStyle={styles.chartXAxisText}
                isAnimated={false}
                disableScroll
                hideOrigin
              />

              <View style={styles.chartLegendGrid}>
                {chartData.items.map((item) => (
                  <View key={item.estado} style={styles.chartLegendItem}>
                    <View style={styles.barLabelWrap}>
                      <View style={[styles.barDot, { backgroundColor: item.color }]} />
                      <Text style={styles.chartLegendLabel} numberOfLines={1}>
                        {item.estado}
                      </Text>
                    </View>
                    <Text style={[styles.chartLegendMeta, { color: item.textColor }]}>
                      {item.cantidad} · {format(item.monto)}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          )}
        </FadeInView>

        {/* Sección Producción Activa */}
        <FadeInView delay={120} style={styles.surfaceCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Icon icon={ChefHat} size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Producción Activa</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate("Pedidos")}
              style={styles.seeAllBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Ver todos los pedidos"
            >
              <Text style={styles.seeAllText}>Ver todos</Text>
              <Icon icon={ArrowRight} size={15} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {loadingPedidos && !refreshing ? (
            <View style={styles.skeletonList}>
              <SkeletonBox height={64} radius={borderRadius.lg} />
              <SkeletonBox height={64} radius={borderRadius.lg} />
            </View>
          ) : stats.produccionActiva.length === 0 ? (
            <View style={styles.emptyBox}>
              <Icon
                icon={CheckCircle2}
                size={30}
                color={colors.tertiary}
              />
              <Text style={styles.emptyBoxTitle}>Sin producción pendiente</Text>
              <Text style={styles.emptyBoxDesc}>
                No hay pedidos en preparación actualmente.
              </Text>
            </View>
          ) : (
            <View style={styles.listGap}>
              {stats.produccionActiva.slice(0, 6).map((order) => {
                const clientName = order.Cliente
                  ? `${order.Cliente.nombre || ""} ${order.Cliente.apellido || ""}`.trim()
                  : "Cliente general";
                const badgeVariant = ORDER_STATE_BADGE[order.estado_entrega] || "pendiente";
                return (
                  <PressableScale
                    key={order.id_pedido}
                    style={styles.prodRow}
                    onPress={() =>
                      navigation.navigate("DetallePedido", {
                        pedidoId: order.id_pedido,
                      })
                    }
                    accessibilityRole="button"
                    accessibilityLabel={`Ver pedido ${order.id_pedido}`}
                  >
                    <View style={styles.prodLeft}>
                      <View style={styles.prodTitleLine}>
                        <Text style={styles.prodId}>#{order.id_pedido}</Text>
                        <Text style={styles.prodClient} numberOfLines={1}>
                          {clientName}
                        </Text>
                      </View>
                      <Text style={styles.prodMeta} numberOfLines={1}>
                        {format(order.costo_total || 0)} · Entrega{" "}
                        {order.fecha_entrega ? String(order.fecha_entrega).slice(0, 10) : "Hoy"}
                      </Text>
                    </View>
                    <Badge label={order.estado_entrega} variant={badgeVariant} />
                  </PressableScale>
                );
              })}
            </View>
          )}
        </FadeInView>

        {/* Bloque Alertas FEFO y Stock con "Ver todo" */}
        <FadeInView delay={150} style={styles.surfaceCard}>
          <View style={styles.sectionHeader}>
            <View style={styles.sectionTitleRow}>
              <Icon icon={BellRing} size={18} color={colors.primary} />
              <Text style={styles.cardTitle}>Alertas FEFO y Stock</Text>
            </View>
            <TouchableOpacity
              onPress={() => navigation.navigate("Notificaciones")}
              style={styles.seeAllBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Ver todas las alertas"
            >
              <Text style={styles.seeAllText}>Ver todo</Text>
              <Icon icon={ArrowRight} size={15} color={colors.primary} />
            </TouchableOpacity>
          </View>

          {loadingAlertas && !refreshing ? (
            <View style={styles.skeletonList}>
              <SkeletonBox height={60} radius={borderRadius.lg} />
            </View>
          ) : topVenc.length === 0 && topStock.length === 0 ? (
            <View style={styles.healthyCard}>
              <View style={styles.healthyIconBox}>
                <Icon icon={BadgeCheck} size={20} color={colors.metricText4} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.healthyTitle}>Todo al día</Text>
                <Text style={styles.healthyDesc}>
                  Inventario saludable: sin lotes próximos a vencer ni insumos en mínimo.
                </Text>
              </View>
            </View>
          ) : (
            <View style={styles.listGap}>
              {topVenc.map((a, idx) => {
                const ingObj =
                  a.ingrediente && typeof a.ingrediente === "object" ? a.ingrediente : null;
                const ingId = ingObj?.id_ingrediente || a.id_ingrediente || null;
                const nombre =
                  ingObj?.nombre_ing ||
                  (typeof a.ingrediente === "string" ? a.ingrediente : "Ingrediente");
                const unidad = ingObj?.unidad_medida || a.unidad || "";
                const dias = Number(a.diasRestantes ?? a.dias ?? 0);
                const isCrit = dias <= 3;
                const diasLabel = dias <= 0 ? "Vence hoy" : `En ${dias}d`;

                return (
                  <PressableScale
                    key={`dash-venc-${a.id_lote || idx}`}
                    style={styles.alertRow}
                    onPress={() =>
                      ingId
                        ? navigation.navigate("DetalleProducto", { ingredienteId: ingId })
                        : navigation.navigate("Notificaciones")
                    }
                  >
                    <View
                      style={[
                        styles.alertIconBox,
                        {
                          backgroundColor: isCrit
                            ? colors.errorContainer
                            : colors.metricBg1,
                        },
                      ]}
                    >
                      <Icon
                        icon={Clock}
                        size={18}
                        color={isCrit ? colors.onErrorContainer : colors.metricText1}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.alertRowTitle} numberOfLines={1}>
                        {nombre}
                      </Text>
                      <Text style={styles.alertRowSub} numberOfLines={1}>
                        {a.id_lote ? `Lote #${a.id_lote} · ` : ""}
                        {toNum(a.cantidad ?? a.cantidad_actual)} {unidad}
                      </Text>
                    </View>
                    <Badge label={diasLabel} variant={isCrit ? "critical" : "warning"} />
                  </PressableScale>
                );
              })}

              {topStock.map((item, idx) => {
                const ingId = item.id_ingrediente || null;
                const nombre = item.nombre_ing || item.nombre || "Ingrediente";
                const unidad = item.unidad_medida || item.unidad || "";
                const stockAct = toNum(item.stock_actual ?? item.stockActual);
                const stockMin = toNum(item.stock_minimo ?? item.stockMinimo);
                const isOut = stockAct <= 0;

                return (
                  <PressableScale
                    key={`dash-stock-${ingId || idx}`}
                    style={styles.alertRow}
                    onPress={() =>
                      ingId
                        ? navigation.navigate("DetalleProducto", { ingredienteId: ingId })
                        : navigation.navigate("Notificaciones")
                    }
                  >
                    <View
                      style={[
                        styles.alertIconBox,
                        {
                          backgroundColor: isOut
                            ? colors.errorContainer
                            : colors.metricBg1,
                        },
                      ]}
                    >
                      <Icon
                        icon={Package}
                        size={18}
                        color={isOut ? colors.onErrorContainer : colors.metricText1}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.alertRowTitle} numberOfLines={1}>
                        {nombre}
                      </Text>
                      <Text style={styles.alertRowSub} numberOfLines={1}>
                        Stock {stockAct} / mín. {stockMin} {unidad}
                      </Text>
                    </View>
                    <Badge
                      label={isOut ? "Sin Stock" : "Stock bajo"}
                      variant={isOut ? "critical" : "warning"}
                    />
                  </PressableScale>
                );
              })}
            </View>
          )}
        </FadeInView>
      </ScrollView>

      <CalculadoraModal
        visible={showCalculadora}
        onClose={() => setShowCalculadora(false)}
      />

      <RegistrarLoteModal
        visible={showLoteModal}
        onClose={() => setShowLoteModal(false)}
        ingredientes={ingredientes}
        onSuccess={(loteInfo: any) => {
          setShowLoteModal(false);
          navigation.navigate("LoteExitoso", { lote: loteInfo });
        }}
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1 },
    content: { padding: spacing.gutter, paddingBottom: 104, gap: spacing.md },
    heroRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    heroTextCol: { flex: 1 },
    greetingText: {
      ...typography.headlineMd,
      color: colors.primary,
      fontSize: 23,
      lineHeight: 29,
    },
    greetingDate: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 13,
      marginTop: 2,
    },
    heroCta: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.primaryContainer,
    },
    heroCtaText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    quickStrip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingVertical: 2,
    },
    quickChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      minHeight: 44,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLowest,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    quickChipPrimary: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    quickChipText: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13,
    },
    quickChipPrimaryText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 13,
    },
    kpiGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    kpiCard: {
      width: "48.3%",
      flexGrow: 1,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 14,
      gap: 6,
      ...(isDark ? {} : shadows.sm),
    },
    kpiTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    kpiLabel: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
      letterSpacing: 0.4,
      flex: 1,
    },
    kpiIconBox: {
      width: 32,
      height: 32,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    kpiValue: {
      ...typography.headlineMd,
      ...tabularNums,
      fontSize: 21,
      lineHeight: 26,
    },
    kpiCaption: {
      ...typography.metadata,
      ...tabularNums,
      fontSize: 11.5,
    },
    surfaceCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.md,
      gap: spacing.sm,
      ...(isDark ? {} : shadows.sm),
    },
    cardHead: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.sm,
    },
    cardTitle: {
      ...typography.titleSm,
      color: colors.onSurface,
      fontSize: 15.5,
    },
    cardSub: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 12,
      marginTop: 1,
    },
    totalPill: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    totalPillText: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    chartWrap: {
      marginTop: 4,
      gap: 12,
      overflow: "hidden",
    },
    chartTopVal: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interBold,
      fontSize: 11,
      marginBottom: 4,
    },
    chartAxisText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
    },
    chartXAxisText: {
      ...typography.metadata,
      fontFamily: fonts.interMedium,
      color: colors.onSurfaceVariant,
      fontSize: 10.5,
    },
    chartLegendGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      paddingTop: 4,
      borderTopWidth: 1,
      borderTopColor: colors.borderWarm,
    },
    chartLegendItem: {
      width: "48%",
      flexGrow: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 6,
    },
    chartLegendLabel: {
      ...typography.metadata,
      fontFamily: fonts.interMedium,
      color: colors.onSurface,
      fontSize: 11.5,
    },
    chartLegendMeta: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interSemiBold,
      fontSize: 11,
    },
    barsList: { gap: 10, marginTop: 2 },
    barRow: { gap: 5 },
    barRowTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    barLabelWrap: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    barDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
    },
    barLabel: {
      ...typography.bodySm,
      fontFamily: fonts.interMedium,
      color: colors.onSurface,
      fontSize: 13,
    },
    barCount: {
      ...typography.labelBold,
      ...tabularNums,
      fontSize: 13,
    },
    barTrack: {
      height: 9,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerHigh,
      overflow: "hidden",
    },
    barFill: {
      height: "100%",
      borderRadius: borderRadius.full,
    },
    sectionHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 8,
    },
    sectionTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      flex: 1,
    },
    seeAllBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      minHeight: 44,
      paddingLeft: 8,
    },
    seeAllText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12.5,
    },
    skeletonList: { gap: spacing.xs },
    listGap: { gap: 8 },
    emptyBox: {
      padding: spacing.md,
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      gap: 4,
    },
    emptyBoxTitle: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13.5,
      marginTop: 2,
    },
    emptyBoxDesc: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      textAlign: "center",
      fontSize: 12,
    },
    prodRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
      minHeight: 56,
      padding: 12,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    prodLeft: { flex: 1, gap: 2 },
    prodTitleLine: { flexDirection: "row", alignItems: "center", gap: 6 },
    prodId: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13,
    },
    prodClient: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
      fontSize: 13.5,
      flex: 1,
    },
    prodMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    healthyCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 12,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    healthyIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: colors.metricBg4,
      alignItems: "center",
      justifyContent: "center",
    },
    healthyTitle: {
      ...typography.labelBold,
      color: colors.tertiary,
      fontSize: 13,
    },
    healthyDesc: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 12,
      marginTop: 1,
    },
    alertRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 56,
      padding: 10,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    alertIconBox: {
      width: 36,
      height: 36,
      borderRadius: 10,
      alignItems: "center",
      justifyContent: "center",
    },
    alertRowTitle: {
      ...typography.labelBold,
      color: colors.onSurface,
      fontSize: 13.5,
    },
    alertRowSub: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
      marginTop: 1,
    },
  });
