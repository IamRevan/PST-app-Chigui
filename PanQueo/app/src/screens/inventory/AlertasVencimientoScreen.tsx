import { useMemo } from "react";
import { View, Text, StyleSheet, ScrollView, TouchableOpacity } from "react-native";
import { ArrowLeft, BadgeCheck, AlarmClock } from "lucide-react-native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Card, Icon } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useAlertasVencimiento } from "../../lib/hooks/useInventario";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface AlertaVencimientoItem {
  id_lote?: number;
  id_ingrediente?: number;
  diasRestantes?: number;
  dias?: number;
  ingrediente?: string;
  Ingrediente?: {
    nombre_ing?: string;
    unidad_medida?: string;
  };
  cantidad?: number | string;
  cantidad_actual?: number | string;
  unidad?: string;
  fechaVencimiento?: string;
  fecha_venc?: string;
}

interface CriticidadInfo {
  label: string;
  color: string;
  bg: string;
  border: string;
}

export interface AlertasVencimientoScreenProps {
  navigation: any;
}

export const AlertasVencimientoScreen = ({ navigation }: AlertasVencimientoScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const { data: rawAlertas, loading } = useAlertasVencimiento();
  const alertas: AlertaVencimientoItem[] = Array.isArray(rawAlertas) ? rawAlertas : [];

  const getCriticidad = (dias: number): CriticidadInfo => {
    if (dias <= 3) {
      return {
        label: "CRÍTICO",
        color: colors.metricText2,
        bg: colors.metricBg2,
        border: colors.metricBorder2,
      };
    }
    if (dias <= 7) {
      return {
        label: "PRÓXIMO",
        color: colors.metricText1,
        bg: colors.metricBg1,
        border: colors.metricBorder1,
      };
    }
    return {
      label: "VIGILANCIA",
      color: colors.onSurfaceVariant,
      bg: colors.surfaceContainerHigh,
      border: colors.borderWarm,
    };
  };

  const criticos = alertas.filter((a) => (a.diasRestantes ?? a.dias ?? 0) <= 3);
  const proximos = alertas.filter(
    (a) => (a.diasRestantes ?? a.dias ?? 0) > 3 && (a.diasRestantes ?? a.dias ?? 0) <= 7,
  );
  const vigilancia = alertas.filter((a) => (a.diasRestantes ?? a.dias ?? 0) > 7);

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
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Alertas de Vencimiento</Text>
            <Text style={styles.subtitle}>
              Lotes con fecha de caducidad en los próximos 7 días
            </Text>
          </View>
        </View>

        <View style={styles.summaryGrid}>
          <View style={[styles.summaryCard, { backgroundColor: colors.metricBg2, borderColor: colors.metricBorder2 }]}>
            <Text style={[styles.summaryValue, { color: colors.metricText2 }]}>
              {criticos.length}
            </Text>
            <Text style={styles.summaryLabel}>Críticos (≤ 3d)</Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: colors.metricBg1, borderColor: colors.metricBorder1 }]}>
            <Text style={[styles.summaryValue, { color: colors.metricText1 }]}>
              {proximos.length}
            </Text>
            <Text style={styles.summaryLabel}>Próximos (4-7d)</Text>
          </View>
          <View style={[styles.summaryCard, { backgroundColor: colors.surfaceContainerLowest, borderColor: colors.borderWarm }]}>
            <Text style={[styles.summaryValue, { color: colors.onSurfaceVariant }]}>
              {vigilancia.length}
            </Text>
            <Text style={styles.summaryLabel}>Vigilancia</Text>
          </View>
        </View>

        {loading && (
          <Text style={styles.loadingText}>Verificando caducidad de lotes...</Text>
        )}

        {!loading && alertas.length === 0 && (
          <View style={styles.emptyCard}>
            <Icon icon={BadgeCheck} size={40} color={colors.tertiary} />
            <Text style={styles.emptyTitle}>¡Todo en orden!</Text>
            <Text style={styles.emptyDesc}>
              No hay materias primas próximas a vencer en los próximos 7 días.
            </Text>
          </View>
        )}

        {!loading &&
          alertas.map((item, idx) => {
            const dias = item.diasRestantes ?? item.dias ?? 0;
            const crit = getCriticidad(dias);
            const nombre =
              item.ingrediente ||
              item.Ingrediente?.nombre_ing ||
              `Ingrediente #${item.id_ingrediente || "?"}`;
            const cantidad = item.cantidad ?? item.cantidad_actual ?? 0;
            const unidad = item.unidad || item.Ingrediente?.unidad_medida || "";
            const fechaVenc = item.fechaVencimiento || item.fecha_venc || "";

            return (
              <Card
                key={item.id_lote ? `lote-${item.id_lote}` : `alert-${idx}`}
                style={[styles.alertCard, { borderColor: crit.border }]}
              >
                <View style={styles.alertHeader}>
                  <View style={styles.alertInfo}>
                    <View style={styles.alertTitleRow}>
                      <Icon icon={AlarmClock} size={20} color={crit.color} />
                      <Text style={styles.alertName} numberOfLines={1}>
                        {nombre}
                      </Text>
                    </View>
                    <View style={[styles.critBadge, { backgroundColor: crit.bg }]}>
                      <Text style={[styles.critBadgeText, { color: crit.color }]}>
                        {crit.label}
                      </Text>
                    </View>
                  </View>
                </View>
                <View style={styles.alertDetails}>
                  <View style={styles.alertStat}>
                    <Text style={styles.statLabel}>Lote</Text>
                    <Text style={styles.statValue}>#{item.id_lote}</Text>
                  </View>
                  <View style={styles.alertStat}>
                    <Text style={styles.statLabel}>Stock Disp.</Text>
                    <Text style={styles.statValue}>
                      {cantidad} {unidad}
                    </Text>
                  </View>
                  <View style={styles.alertStat}>
                    <Text style={styles.statLabel}>Vencimiento</Text>
                    <Text style={styles.statValue}>
                      {String(fechaVenc).slice(0, 10) || "—"}
                    </Text>
                  </View>
                  <View style={styles.alertStat}>
                    <Text style={styles.statLabel}>Tiempo</Text>
                    <Text style={[styles.statValue, { color: crit.color, fontFamily: fonts.interBold }]}>
                      {dias} día{dias === 1 ? "" : "s"}
                    </Text>
                  </View>
                </View>
              </Card>
            );
          })}
      </ScrollView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.sm },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      marginBottom: spacing.xs,
      paddingTop: 4,
    },
    headerTextWrap: { flex: 1 },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: "center",
      alignItems: "center",
    },
    title: { ...typography.headlineMd, fontSize: 19, color: colors.onSurface },
    subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    summaryGrid: { flexDirection: "row", gap: spacing.base, marginVertical: 4 },
    summaryCard: {
      flex: 1,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      alignItems: "center",
      gap: 2,
      ...shadows.sm,
    },
    summaryValue: { ...typography.valueDisplay, ...tabularNums, fontSize: 22 },
    summaryLabel: {
      ...typography.labelCaption,
      color: colors.onSurfaceVariant,
      fontSize: 10,
      textAlign: "center",
    },
    loadingText: {
      ...typography.bodySm,
      textAlign: "center",
      padding: spacing.xl,
      color: colors.onSurfaceVariant,
    },
    alertCard: {
      padding: spacing.md,
      gap: spacing.sm,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
    },
    alertHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    alertInfo: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: spacing.base,
      flex: 1,
    },
    alertTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.base, flex: 1 },
    alertName: { ...typography.titleSm, color: colors.onSurface, fontSize: 15, flex: 1 },
    critBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    critBadgeText: {
      ...typography.metadata,
      fontFamily: fonts.interBold,
      fontSize: 10,
      textTransform: "uppercase",
    },
    alertDetails: {
      flexDirection: "row",
      justifyContent: "space-between",
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      padding: 10,
      borderRadius: borderRadius.lg,
      gap: spacing.base,
    },
    alertStat: { alignItems: "center", flex: 1 },
    statLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 10 },
    statValue: {
      ...typography.bodySm,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 12,
      fontFamily: fonts.interSemiBold,
    },
    emptyCard: {
      alignItems: "center",
      justifyContent: "center",
      padding: spacing.xl,
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
      marginTop: spacing.md,
    },
    emptyTitle: { ...typography.titleSm, color: colors.tertiary, fontSize: 16 },
    emptyDesc: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center", fontSize: 13 },
  });
