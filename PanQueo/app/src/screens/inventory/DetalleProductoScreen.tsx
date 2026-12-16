import { useState, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
} from "react-native";
import { ArrowLeft, UtensilsCrossed, Package, History, ArrowUp, ArrowDown } from "lucide-react-native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, Icon } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { AjusteInventarioModal, LoteAjusteItem } from "./AjusteInventarioModal";
import { useLotesByIngrediente } from "../../lib/hooks/useLotes";
import { useIngredienteById, useMovimientosInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import { hoyLocalISO } from "../../lib/utils/constants";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type ToneKind = "ok" | "warn" | "err" | "info";

interface LoteDetalleItem extends LoteAjusteItem {
  precio_compra_unitario?: number | string | null;
}

interface MovimientoInventarioItem {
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

export interface DetalleProductoScreenProps {
  navigation: any;
  route?: any;
}

const MOV_META: Record<string, { label: string; tone: ToneKind }> = {
  compra: { label: "Compra", tone: "ok" },
  consumo_pedido: { label: "Consumo pedido", tone: "warn" },
  ajuste_manual: { label: "Ajuste manual", tone: "info" },
  reversa_cancelacion: { label: "Reversa cancelación", tone: "ok" },
  merma_produccion: { label: "Merma producción", tone: "err" },
};

export const DetalleProductoScreen = ({ navigation, route }: DetalleProductoScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const ingredienteId = route?.params?.ingredienteId;
  const [showAjusteModal, setShowAjusteModal] = useState<boolean>(false);
  const [selectedLote, setSelectedLote] = useState<LoteAjusteItem | null>(null);

  const {
    data: ingrediente,
    loading: loadingIngrediente,
    refetch: refetchIngrediente,
  } = useIngredienteById(ingredienteId);
  const { data: lotes, loading: loadingLotes, refetch: refetchLotes } = useLotesByIngrediente(ingredienteId);
  const {
    data: movData,
    loading: loadingMovs,
    refetch: refetchMovimientos,
  } = useMovimientosInventario(ingredienteId);
  const movimientos: MovimientoInventarioItem[] = Array.isArray(movData?.movimientos)
    ? movData.movimientos
    : [];
  const { formatDual } = useCurrency();
  const hoyISO = hoyLocalISO();

  const handleAjuste = (lote: LoteAjusteItem | null = null) => {
    setSelectedLote(lote);
    setShowAjusteModal(true);
  };

  const getToneColors = (tone: ToneKind) => {
    if (tone === "ok") return { bg: colors.metricBg4, text: colors.metricText4 };
    if (tone === "warn") return { bg: colors.metricBg1, text: colors.metricText1 };
    if (tone === "err") return { bg: colors.metricBg2, text: colors.metricText2 };
    return { bg: colors.metricBg3, text: colors.metricText3 };
  };

  const lotesLista: LoteDetalleItem[] = Array.isArray(lotes) ? lotes : [];

  return (
    <ScreenWrapper>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
      >
        <View style={styles.header}>
          <TouchableOpacity
            onPress={() => navigation.goBack()}
            style={styles.backBtn}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <Icon icon={ArrowLeft} size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <View style={styles.headerInfo}>
            <Text style={styles.headerTitle}>Detalle del Insumo</Text>
            <Text style={styles.headerSub}>Control de lotes FEFO y trazabilidad</Text>
          </View>
        </View>

        <View style={styles.infoCard}>
          {loadingIngrediente ? (
            <Text style={styles.loadingText}>Cargando ingrediente...</Text>
          ) : (
            <>
              <View style={styles.infoTopRow}>
                <View style={styles.iconCircle}>
                  <Icon icon={UtensilsCrossed} size={26} color={colors.primary} />
                </View>
                <View style={styles.nameWrap}>
                  <Text style={styles.productName}>{ingrediente?.nombre_ing || "Ingrediente"}</Text>
                  <Text style={styles.productCat}>
                    {ingrediente?.categoria || "General"} · Unidad: {ingrediente?.unidad_medida || "—"}
                  </Text>
                </View>
                <View style={styles.skuBadge}>
                  <Text style={styles.skuText}>ID-{ingrediente?.id_ingrediente ?? "—"}</Text>
                </View>
              </View>

              <View style={styles.detailsGrid}>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Stock Actual</Text>
                  <Text style={[styles.detailValue, { color: colors.primary }]}>
                    {parseFloat(String(ingrediente?.stock_actual || 0))} {ingrediente?.unidad_medida || ""}
                  </Text>
                </View>
                <View style={styles.detailBox}>
                  <Text style={styles.detailLabel}>Stock Mínimo</Text>
                  <Text style={styles.detailValue}>
                    {parseFloat(String(ingrediente?.stock_minimo || 0))} {ingrediente?.unidad_medida || ""}
                  </Text>
                </View>
              </View>

              <View style={styles.infoActions}>
                <Button
                  title="Ajustar Stock"
                  variant="primary"
                  onPress={() => handleAjuste()}
                  style={styles.actionBtn}
                />
                <Button
                  title="Historial Completo"
                  variant="outline"
                  onPress={() =>
                    navigation.navigate("HistorialProducto", {
                      ingredienteId: ingrediente?.id_ingrediente,
                    })
                  }
                  style={styles.actionBtn}
                />
              </View>
            </>
          )}
        </View>

        <View style={styles.lotsSection}>
          <View style={styles.lotsHeader}>
            <View style={styles.lotsTitleRow}>
              <Icon icon={Package} size={18} color={colors.primary} />
              <Text style={styles.lotsTitle}>Lotes en Inventario (FEFO)</Text>
            </View>
            <Text style={styles.lotsOrder}>Ordenados por vencimiento ascendente · toca un lote para ajustar</Text>
          </View>
          <View style={styles.lotsCard}>
            <View style={styles.lotsHead}>
              <Text style={[styles.lotTh, { flex: 1.2 }]}>N° Lote</Text>
              <Text style={styles.lotTh}>Disp.</Text>
              <Text style={styles.lotTh}>Vence</Text>
              <Text style={[styles.lotTh, { textAlign: "right" }]}>Estado</Text>
            </View>
            {loadingLotes && (
              <Text style={styles.emptyLotesText}>Cargando lotes...</Text>
            )}

            {!loadingLotes && lotesLista.length === 0 && (
              <Text style={styles.emptyLotesText}>
                Sin lotes activos en existencia para este ingrediente.
              </Text>
            )}

            {!loadingLotes &&
              lotesLista.map((lot, i) => {
                const fechaVencISO = String(lot.fecha_venc || "").slice(0, 10);
                const isExpired = Boolean(fechaVencISO) && fechaVencISO < hoyISO;
                const cant = parseFloat(String(lot.cantidad_actual || 0));
                return (
                  <TouchableOpacity
                    key={lot.id_lote || i}
                    style={[
                      styles.lotRow,
                      i < lotesLista.length - 1 && styles.lotRowBorder,
                    ]}
                    onPress={() => handleAjuste(lot)}
                    activeOpacity={0.7}
                  >
                    <View style={{ flex: 1.2 }}>
                      <Text style={styles.lotId}>#{lot.id_lote}</Text>
                      {lot.precio_compra_unitario ? (
                        <Text style={styles.lotPrice}>
                          {formatDual(lot.precio_compra_unitario)}/u
                        </Text>
                      ) : null}
                    </View>
                    <Text style={styles.lotQty}>
                      {cant} {ingrediente?.unidad_medida}
                    </Text>
                    <Text style={styles.lotDate}>
                      {fechaVencISO || "—"}
                    </Text>
                    <View style={styles.lotStatusWrap}>
                      <View
                        style={[
                          styles.statusBadge,
                          isExpired ? styles.statusExpired : styles.statusNormal,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusBadgeText,
                            isExpired ? styles.statusExpiredText : styles.statusNormalText,
                          ]}
                        >
                          {isExpired ? "Vencido" : "Activo"}
                        </Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
          </View>
        </View>

        <View style={styles.lotsSection}>
          <View style={styles.lotsHeader}>
            <View style={styles.lotsTitleRow}>
              <Icon icon={History} size={18} color={colors.primary} />
              <Text style={styles.lotsTitle}>Bitácora de Movimientos</Text>
            </View>
            <Text style={styles.lotsOrder}>Últimos ingresos, ajustes y consumos FIFO</Text>
          </View>
          <View style={styles.lotsCard}>
            {loadingMovs ? (
              <Text style={styles.emptyLotesText}>Cargando movimientos...</Text>
            ) : movimientos.length === 0 ? (
              <Text style={styles.emptyLotesText}>
                Sin movimientos registrados para este insumo.
              </Text>
            ) : (
              movimientos.slice(0, 10).map((m, idx) => {
                const delta = parseFloat(String(m.cantidad_delta || 0));
                const esPositivo = delta >= 0;
                const unit = ingrediente?.unidad_medida || "";
                const usuarioNombre = m.Usuario?.nombre || m.Usuario?.correo || "Sistema";
                const fechaMov = m.created_at
                  ? String(m.created_at).slice(0, 16).replace("T", " ")
                  : "—";
                const meta = MOV_META[m.tipo || ""] || { label: m.tipo || "Movimiento", tone: "info" as ToneKind };
                const tone = getToneColors(meta.tone);
                return (
                  <View
                    key={m.id_movimiento || idx}
                    style={[
                      styles.bitRow,
                      idx < Math.min(movimientos.length, 10) - 1 && styles.lotRowBorder,
                    ]}
                  >
                    <View style={styles.bitTop}>
                      <View style={[styles.bitBadge, { backgroundColor: tone.bg }]}>
                        <Icon
                          icon={esPositivo ? ArrowUp : ArrowDown}
                          size={13}
                          color={tone.text}
                        />
                        <Text style={[styles.bitTipoText, { color: tone.text }]}>
                          {meta.label}
                        </Text>
                      </View>
                      <Text
                        style={[
                          styles.bitDelta,
                          { color: esPositivo ? colors.tertiary : colors.error },
                        ]}
                      >
                        {esPositivo ? "+" : ""}{delta} {unit}
                      </Text>
                    </View>
                    {m.motivo ? <Text style={styles.bitMotivo}>{m.motivo}</Text> : null}
                    <View style={styles.bitMetaRow}>
                      <Text style={styles.bitMeta}>
                        {usuarioNombre}
                        {m.stock_resultante !== undefined && m.stock_resultante !== null
                          ? ` · Stock: ${parseFloat(String(m.stock_resultante))} ${unit}`
                          : ""}
                      </Text>
                      <Text style={styles.bitMeta}>{fechaMov}</Text>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        </View>
      </ScrollView>

      <AjusteInventarioModal
        visible={showAjusteModal}
        onClose={() => setShowAjusteModal(false)}
        ingrediente={ingrediente}
        lote={selectedLote}
        lotes={lotesLista}
        onSuccess={(data) => {
          refetchIngrediente();
          refetchLotes();
          refetchMovimientos();
          navigation.navigate("LoteExitoso", data);
        }}
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 40, gap: spacing.md },
    header: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
      paddingTop: 4,
      marginBottom: spacing.xs,
    },
    backBtn: {
      width: 44,
      height: 44,
      borderRadius: borderRadius.full,
      backgroundColor: colors.surfaceContainerLow,
      justifyContent: "center",
      alignItems: "center",
    },
    headerInfo: { flex: 1 },
    headerTitle: { ...typography.headlineMd, fontSize: 19, color: colors.onSurface },
    headerSub: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    loadingText: {
      ...typography.bodySm,
      textAlign: "center",
      padding: spacing.md,
      color: colors.onSurfaceVariant,
    },
    infoCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      padding: spacing.md,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      ...shadows.sm,
      gap: spacing.md,
    },
    infoTopRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm },
    iconCircle: {
      width: 46,
      height: 46,
      borderRadius: 23,
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      justifyContent: "center",
      alignItems: "center",
    },
    nameWrap: { flex: 1, gap: 2 },
    productName: { ...typography.titleSm, color: colors.onSurface, fontSize: 17 },
    productCat: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
    skuBadge: {
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
    },
    skuText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.primary,
      fontFamily: fonts.interBold,
    },
    detailsGrid: { flexDirection: "row", gap: spacing.sm },
    detailBox: {
      flex: 1,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      padding: spacing.sm,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: 2,
    },
    detailLabel: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    detailValue: {
      ...typography.titleSm,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 16,
    },
    infoActions: { flexDirection: "row", gap: spacing.base },
    actionBtn: { flex: 1 },
    lotsSection: { gap: spacing.base },
    lotsHeader: { gap: 2 },
    lotsTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.base },
    lotsTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 13,
      textTransform: "uppercase",
    },
    lotsOrder: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 11 },
    lotsCard: {
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      overflow: "hidden",
      ...shadows.sm,
    },
    lotsHead: {
      flexDirection: "row",
      backgroundColor: colors.surfaceContainerLow,
      paddingVertical: 10,
      paddingHorizontal: 14,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    lotTh: { ...typography.labelCaption, color: colors.onSurfaceVariant, flex: 1, fontSize: 11 },
    lotRow: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 52,
      paddingVertical: 10,
      paddingHorizontal: 14,
    },
    lotRowBorder: { borderBottomWidth: 1, borderBottomColor: colors.borderWarm },
    lotId: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.primary,
      fontSize: 13,
    },
    lotPrice: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    lotQty: {
      ...typography.bodySm,
      ...tabularNums,
      flex: 1,
      color: colors.onSurface,
      fontSize: 13,
    },
    lotDate: {
      ...typography.metadata,
      ...tabularNums,
      flex: 1,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    lotStatusWrap: { flex: 1, alignItems: "flex-end" },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: borderRadius.full },
    statusNormal: { backgroundColor: colors.metricBg4 },
    statusExpired: { backgroundColor: colors.metricBg2 },
    statusBadgeText: {
      ...typography.metadata,
      fontSize: 10,
      fontFamily: fonts.interBold,
      textTransform: "uppercase",
    },
    statusNormalText: { color: colors.metricText4 },
    statusExpiredText: { color: colors.metricText2 },
    emptyLotesText: {
      ...typography.bodySm,
      padding: spacing.lg,
      textAlign: "center",
      color: colors.onSurfaceVariant,
      fontSize: 13,
    },
    bitRow: {
      paddingVertical: 12,
      paddingHorizontal: 14,
      gap: 6,
    },
    bitTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.base,
    },
    bitBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: borderRadius.md,
    },
    bitTipoText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      fontSize: 11,
    },
    bitDelta: {
      ...typography.labelBold,
      ...tabularNums,
      fontSize: 13,
    },
    bitMotivo: {
      ...typography.bodySm,
      color: colors.onSurface,
      fontSize: 12,
    },
    bitMetaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.base,
    },
    bitMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
  });
