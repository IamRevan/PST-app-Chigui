import { useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import {
  useClienteById,
  useClienteHistorial,
} from "../../lib/hooks/useClientes";
import { useCurrency } from "../../lib/currency";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface PedidoClienteHistorial {
  id_pedido: number;
  fecha_pedido?: string;
  costo_total?: number | string;
  estado_entrega?: string;
}

export interface HistorialClienteScreenProps {
  navigation: any;
  route?: any;
}

export const HistorialClienteScreen = ({ navigation, route }: HistorialClienteScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const clienteId = route?.params?.clienteId;
  const { format } = useCurrency();

  const { data: cliente, loading: loadingCliente } = useClienteById(clienteId);
  const { data: pedidos, loading: loadingPedidos } = useClienteHistorial(clienteId);
  const pedidosList: PedidoClienteHistorial[] = Array.isArray(pedidos) ? pedidos : [];

  const getInitial = (name?: string) => (name || "C").trim().charAt(0).toUpperCase() || "C";
  const totalGastado = pedidosList.reduce(
    (sum, p) => sum + parseFloat(String(p.costo_total || 0)),
    0,
  );

  const getOrderStatusStyle = (estado?: string) => {
    if (estado === "Entregado") return { bg: colors.entregadoBg, text: colors.entregado };
    if (estado === "Listo") return { bg: colors.listoBg, text: colors.listo };
    if (estado === "En Cocina") return { bg: colors.enCocinaBg, text: colors.enCocina };
    if (estado === "Cancelado") return { bg: colors.metricBg2, text: colors.metricText2 };
    return { bg: colors.pendienteBg, text: colors.pendiente };
  };

  if (!clienteId) {
    return (
      <ScreenWrapper>
        <Text style={styles.emptyText}>Selecciona un cliente</Text>
      </ScreenWrapper>
    );
  }

  return (
    <ScreenWrapper>
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          style={styles.backRow}
          activeOpacity={0.7}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Volver a Clientes"
        >
          <View style={styles.backIconWrap}>
            <MaterialIcons name="arrow-back" size={22} color={colors.onSurface} />
          </View>
          <Text style={styles.backLabel}>Volver a Clientes</Text>
        </TouchableOpacity>

        <View style={styles.profileCard}>
          {loadingCliente ? (
            <Text style={styles.loadingText}>Cargando información del cliente...</Text>
          ) : (
            <>
              <View style={styles.profileTop}>
                <View style={styles.profileAvatar}>
                  <Text style={styles.avatarText}>
                    {getInitial(cliente?.nombre)}
                  </Text>
                </View>
                <View style={styles.profileInfo}>
                  <Text style={styles.profileName}>
                    {cliente?.nombre} {cliente?.apellido || ""}
                  </Text>
                  <View style={styles.cedulaPill}>
                    <MaterialIcons name="badge" size={14} color={colors.metricText1} />
                    <Text style={styles.cedulaPillText}>
                      C.I. {cliente?.cedula || "N/A"}
                    </Text>
                  </View>
                </View>
              </View>

              <View style={styles.contactBox}>
                <View style={styles.contactRow}>
                  <MaterialIcons name="phone" size={16} color={colors.primary} />
                  <Text style={styles.contactText}>
                    {cliente?.telefono || "Sin teléfono"}
                  </Text>
                </View>
                <View style={styles.contactRow}>
                  <MaterialIcons name="location-on" size={16} color={colors.primary} />
                  <Text style={styles.contactText}>
                    {cliente?.direccion || "Sin dirección registrada"}
                  </Text>
                </View>
              </View>

              <Button
                title="+ Nuevo Pedido para este Cliente"
                variant="primary"
                onPress={() =>
                  navigation.navigate("NuevoPedido", {
                    clienteId: cliente?.id_cliente,
                    clienteNombre: cliente?.nombre,
                  })
                }
              />
            </>
          )}
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Pedidos</Text>
            <Text style={styles.statValue}>{pedidosList.length}</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statLabel}>Total Gastado</Text>
            <Text style={styles.statValueBold} numberOfLines={1}>
              {format(totalGastado)}
            </Text>
          </View>
          <View style={[styles.statCard, styles.statCardAccent]}>
            <Text style={styles.statLabel}>Fidelidad</Text>
            <Text style={styles.statValueSm}>
              {cliente?.puntos_fidelidad || 0} pts
            </Text>
          </View>
        </View>

        <View style={styles.tableCard}>
          <View style={styles.tableHeader}>
            <MaterialIcons name="history" size={20} color={colors.primary} />
            <Text style={styles.tableTitle}>Historial de Órdenes</Text>
          </View>
          <View style={styles.tableHead}>
            <Text style={[styles.th, styles.thFirst]}># Pedido</Text>
            <Text style={styles.th}>Fecha</Text>
            <Text style={styles.th}>Total</Text>
            <Text style={[styles.th, styles.thRight]}>Estado</Text>
          </View>
          {loadingPedidos && (
            <Text style={styles.emptyRow}>Cargando historial...</Text>
          )}
          {!loadingPedidos && pedidosList.length === 0 && (
            <Text style={styles.emptyRow}>No hay pedidos registrados para este cliente</Text>
          )}
          {!loadingPedidos &&
            pedidosList.map((o, i) => {
              const badge = getOrderStatusStyle(o.estado_entrega);
              return (
                <TouchableOpacity
                  key={o.id_pedido}
                  style={[
                    styles.tableRow,
                    i < pedidosList.length - 1 && styles.tableRowBorder,
                  ]}
                  onPress={() =>
                    navigation.navigate("DetallePedido", {
                      pedidoId: o.id_pedido,
                    })
                  }
                  activeOpacity={0.7}
                >
                  <Text style={[styles.td, styles.tdId]}>#{o.id_pedido}</Text>
                  <Text style={styles.td}>
                    {o.fecha_pedido ? String(o.fecha_pedido).slice(0, 10) : "—"}
                  </Text>
                  <Text style={[styles.td, styles.tdBold]}>
                    {format(o.costo_total || 0)}
                  </Text>
                  <View style={[styles.td, styles.tdRight]}>
                    <View style={[styles.statusBadge, { backgroundColor: badge.bg }]}>
                      <Text style={[styles.statusBadgeText, { color: badge.text }]}>
                        {o.estado_entrega}
                      </Text>
                    </View>
                  </View>
                </TouchableOpacity>
              );
            })}
        </View>
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
    emptyText: {
      ...typography.bodySm,
      textAlign: "center",
      padding: spacing.xl,
      color: colors.onSurfaceVariant,
    },
    loadingText: {
      ...typography.bodySm,
      textAlign: "center",
      width: "100%",
      padding: spacing.md,
      color: colors.onSurfaceVariant,
    },
    backRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.base,
      minHeight: 44,
      alignSelf: "flex-start",
    },
    backIconWrap: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: "center",
      alignItems: "center",
    },
    backLabel: { ...typography.labelBold, color: colors.onSurface, fontSize: 14 },
    profileCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.md,
      ...shadows.sm,
    },
    profileTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.md,
    },
    profileAvatar: {
      width: 58,
      height: 58,
      borderRadius: 29,
      backgroundColor: colors.primaryContainer,
      justifyContent: "center",
      alignItems: "center",
    },
    avatarText: {
      ...typography.headlineMd,
      fontFamily: fonts.poppinsBold,
      color: colors.onPrimaryContainer,
      fontSize: 24,
    },
    profileInfo: { flex: 1, gap: 6 },
    profileName: { ...typography.titleSm, color: colors.onSurface, fontSize: 18 },
    cedulaPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      alignSelf: "flex-start",
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 10,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    cedulaPillText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.metricText1,
      fontSize: 12,
    },
    contactBox: {
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: spacing.sm,
      gap: spacing.base,
    },
    contactRow: { flexDirection: "row", alignItems: "center", gap: spacing.base },
    contactText: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 13,
      flex: 1,
    },
    statsRow: { flexDirection: "row", gap: spacing.base },
    statCard: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.sm,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      alignItems: "center",
      gap: 2,
      ...shadows.sm,
    },
    statCardAccent: {
      backgroundColor: colors.metricBg1,
      borderColor: colors.metricBorder1,
    },
    statLabel: {
      ...typography.labelCaption,
      color: colors.onSurfaceVariant,
      fontSize: 10,
      textAlign: "center",
    },
    statValue: {
      ...typography.titleSm,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 16,
    },
    statValueBold: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13,
    },
    statValueSm: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.metricText1,
      fontSize: 13,
    },
    tableCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      overflow: "hidden",
      ...shadows.sm,
    },
    tableHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.base,
      paddingHorizontal: 14,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    tableTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
      textTransform: "uppercase",
    },
    tableHead: {
      flexDirection: "row",
      backgroundColor: colors.surfaceContainerLow,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    th: { ...typography.labelCaption, color: colors.onSurfaceVariant, flex: 1, fontSize: 11 },
    thFirst: { flex: 1 },
    thRight: { textAlign: "right" },
    tableRow: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 48,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    tableRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderWarm },
    td: {
      ...typography.bodySm,
      ...tabularNums,
      flex: 1,
      color: colors.onSurface,
      fontSize: 12,
    },
    tdId: { ...typography.labelBold, ...tabularNums, color: colors.primary },
    tdBold: { fontFamily: fonts.interSemiBold },
    tdRight: { alignItems: "flex-end" },
    statusBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: borderRadius.full,
    },
    statusBadgeText: {
      ...typography.metadata,
      fontSize: 10,
      fontFamily: fonts.interBold,
    },
    emptyRow: {
      ...typography.bodySm,
      padding: spacing.lg,
      textAlign: "center",
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
  });
