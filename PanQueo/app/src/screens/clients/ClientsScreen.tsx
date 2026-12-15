import { useState, useCallback, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  RefreshControl,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { useFocusEffect } from "@react-navigation/native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, PressableScale, FadeInView, SkeletonBox } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { RegistrarClienteModal } from "./RegistrarClienteModal";
import { useClientes } from "../../lib/hooks/useClientes";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface ClienteItem {
  id_cliente: number;
  nombre?: string;
  apellido?: string;
  cedula?: string | null;
  telefono?: string | null;
  direccion?: string | null;
  puntos_fidelidad?: number;
}

export interface ClientsScreenProps {
  navigation: any;
}

export const ClientsScreen = ({ navigation }: ClientsScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [search, setSearch] = useState<string>("");
  const [showModal, setShowModal] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const { data: rawClients, loading, refetch } = useClientes();
  const clients: ClienteItem[] = Array.isArray(rawClients)
    ? rawClients
    : (rawClients?.clientes || []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const full = `${c.nombre || ""} ${c.apellido || ""}`.toLowerCase();
      return (
        full.includes(q) ||
        String(c.telefono || "").toLowerCase().includes(q) ||
        String(c.cedula || "").toLowerCase().includes(q)
      );
    });
  }, [clients, search]);

  const getInitial = (name?: string) => (name || "C").trim().charAt(0).toUpperCase() || "C";

  return (
    <ScreenWrapper edges={[]}>
      <ScrollView
        style={styles.container}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[colors.primary]}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.header}>
          <View style={styles.headerTextWrap}>
            <Text style={styles.title}>Directorio de Clientes</Text>
            <Text style={styles.subtitle}>{clients.length} clientes registrados</Text>
          </View>
          <Button
            title="+ Nuevo Cliente"
            variant="primary"
            onPress={() => setShowModal(true)}
          />
        </View>

        <View style={styles.searchRow}>
          <MaterialIcons name="search" size={20} color={colors.onSurfaceVariant} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar cliente por nombre, cédula o teléfono..."
            placeholderTextColor={colors.outline}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch("")}
              style={styles.clearBtn}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
            >
              <MaterialIcons name="close" size={18} color={colors.onSurfaceVariant} />
            </TouchableOpacity>
          ) : null}
        </View>

        {loading && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={108} radius={borderRadius.xl} />
            <SkeletonBox height={108} radius={borderRadius.xl} />
            <SkeletonBox height={108} radius={borderRadius.xl} />
          </View>
        )}

        {!loading &&
          filtered.map((c, idx) => {
            const fullName = `${c.nombre || ""} ${c.apellido || ""}`.trim() || "Cliente";
            return (
              <FadeInView key={c.id_cliente} delay={Math.min(120, idx * 25)}>
                <PressableScale
                  style={styles.clientCard}
                  onPress={() =>
                    navigation.navigate("HistorialCliente", {
                      clienteId: c.id_cliente,
                    })
                  }
                >
                  <View style={styles.cardTop}>
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{getInitial(fullName)}</Text>
                    </View>
                    <View style={styles.clientInfo}>
                      <Text style={styles.clientName} numberOfLines={1}>
                        {fullName}
                      </Text>
                      <View style={styles.phoneRow}>
                        <MaterialIcons name="phone" size={14} color={colors.primary} />
                        <Text style={styles.clientPhone}>
                          {c.telefono || "Sin teléfono"}
                        </Text>
                      </View>
                    </View>
                    <MaterialIcons name="chevron-right" size={22} color={colors.outline} />
                  </View>

                  <View style={styles.cardFooter}>
                    {c.cedula ? (
                      <View style={styles.cedulaBadge}>
                        <Text style={styles.cedulaText}>C.I. {c.cedula}</Text>
                      </View>
                    ) : (
                      <Text style={styles.noCedulaText}>Sin cédula</Text>
                    )}

                    <View style={styles.footerRight}>
                      <Text style={styles.pointsText}>
                        {c.puntos_fidelidad || 0} pts
                      </Text>
                      <View style={styles.historyLink}>
                        <Text style={styles.historyLinkText}>Historial</Text>
                        <MaterialIcons name="arrow-forward" size={14} color={colors.primary} />
                      </View>
                    </View>
                  </View>
                </PressableScale>
              </FadeInView>
            );
          })}

        {!loading && filtered.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="people-outline" size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin clientes encontrados</Text>
            <Text style={styles.emptyText}>
              {search
                ? "No hay coincidencias para tu búsqueda."
                : "Registra tu primer cliente para empezar a gestionar pedidos y fidelidad."}
            </Text>
          </FadeInView>
        )}
      </ScrollView>

      <RegistrarClienteModal
        visible={showModal}
        onClose={() => setShowModal(false)}
        onSuccess={() => {
          refetch();
        }}
      />
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: spacing.sm,
      marginBottom: spacing.xs,
    },
    headerTextWrap: { flex: 1 },
    title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
    subtitle: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLowest,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.base,
    },
    searchInput: {
      ...typography.bodySm,
      flex: 1,
      color: colors.onSurface,
      paddingVertical: 8,
    },
    clearBtn: {
      minWidth: 32,
      minHeight: 32,
      alignItems: "center",
      justifyContent: "center",
    },
    skeletonList: { gap: spacing.sm },
    clientCard: {
      backgroundColor: colors.surfaceContainerLowest,
      padding: spacing.md,
      borderRadius: borderRadius.xl,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      gap: spacing.sm,
      ...shadows.sm,
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
    },
    avatar: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: colors.primaryContainer,
      justifyContent: "center",
      alignItems: "center",
    },
    avatarText: {
      ...typography.titleSm,
      fontFamily: fonts.poppinsBold,
      color: colors.onPrimaryContainer,
    },
    clientInfo: { flex: 1, gap: 2 },
    clientName: {
      ...typography.productTitle,
      fontSize: 15,
      color: colors.onSurface,
    },
    phoneRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    clientPhone: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    cardFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingTop: spacing.base,
      borderTopWidth: 1,
      borderTopColor: colors.borderWarm,
      gap: spacing.base,
    },
    cedulaBadge: {
      backgroundColor: colors.metricBg1,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.md,
    },
    cedulaText: {
      ...typography.metadata,
      ...tabularNums,
      fontFamily: fonts.interBold,
      color: colors.metricText1,
      fontSize: 11,
    },
    noCedulaText: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 12,
    },
    footerRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: spacing.sm,
    },
    pointsText: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11,
    },
    historyLink: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    historyLinkText: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
    },
    emptyTitle: { ...typography.titleSm, fontSize: 15, color: colors.onSurface },
    emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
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
  });
