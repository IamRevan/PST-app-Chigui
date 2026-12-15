import { useState, useCallback } from "react";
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
  colors,
  fonts,
  typography,
  spacing,
  borderRadius,
  shadows,
} from "../../lib/theme";
import { RegistrarClienteModal } from "./RegistrarClienteModal";
import { useClientes } from "../../lib/hooks/useClientes";

export const ClientsScreen = ({ navigation }) => {
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const { data: rawClients, loading, refetch } = useClientes();
  const clients = Array.isArray(rawClients) ? rawClients : (rawClients?.clientes || []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  // Refresca al volver a la pantalla (nuevo cliente, etc.)
  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch]),
  );

  const filtered = clients.filter((c) => {
    const q = search.toLowerCase();
    return (
      (c.nombre || "").toLowerCase().includes(q) ||
      (c.apellido || "").toLowerCase().includes(q) ||
      String(c.telefono || "").includes(q) ||
      String(c.cedula || "").toLowerCase().includes(q)
    );
  });

  const getInitial = (name) => (name || "?").charAt(0).toUpperCase();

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
        <View style={styles.header}>
          <View>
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
          <MaterialIcons name="search" size={20} color={colors.outline} />
          <TextInput
            style={styles.searchInput}
            placeholder="Buscar por nombre, CI o teléfono..."
            placeholderTextColor={colors.outline}
            value={search}
            onChangeText={setSearch}
          />
          {search ? (
            <TouchableOpacity
              onPress={() => setSearch("")}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
            >
              <MaterialIcons name="close" size={18} color={colors.outline} />
            </TouchableOpacity>
          ) : null}
        </View>

        {loading && (
          <View style={styles.skeletonList}>
            <SkeletonBox height={84} radius={borderRadius.lg} />
            <SkeletonBox height={84} radius={borderRadius.lg} />
            <SkeletonBox height={84} radius={borderRadius.lg} />
          </View>
        )}

        {!loading &&
          filtered.map((c, idx) => (
            <FadeInView key={c.id_cliente} delay={Math.min(120, idx * 25)}>
              <PressableScale
                style={styles.clientCard}
                onPress={() =>
                  navigation.navigate("HistorialCliente", {
                    clienteId: c.id_cliente,
                  })
                }
              >
                <View style={styles.clientLeft}>
                  <View style={styles.avatar}>
                    <Text style={styles.avatarText}>{getInitial(c.nombre)}</Text>
                  </View>
                  <View style={styles.clientInfo}>
                    <Text style={styles.clientName}>
                      {c.nombre} {c.apellido || ""}
                    </Text>
                    <View style={styles.phoneRow}>
                      <MaterialIcons name="phone" size={14} color={colors.primary} />
                      <Text style={styles.clientPhone}>{c.telefono || "Sin teléfono"}</Text>
                    </View>
                    <Text style={styles.clientMeta}>
                      CI: {c.cedula || "—"} · Fidelidad: {c.puntos_fidelidad || 0} pts
                    </Text>
                  </View>
                </View>
                <MaterialIcons name="chevron-right" size={22} color={colors.outline} />
              </PressableScale>
            </FadeInView>
          ))}

        {!loading && filtered.length === 0 && (
          <FadeInView style={styles.emptyCard}>
            <MaterialIcons name="people-outline" size={40} color={colors.outline} />
            <Text style={styles.emptyTitle}>Sin clientes encontrados</Text>
            <Text style={styles.emptyText}>
              {search ? "No hay coincidencias para tu búsqueda." : "Registra tu primer cliente para llevar su historial y fidelidad."}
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

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, paddingBottom: 100, gap: spacing.sm },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: spacing.xs,
  },
  title: { ...typography.headlineMd, fontSize: 20, color: colors.onSurface },
  subtitle: { ...typography.metadata, color: colors.onSurfaceVariant, marginTop: -2 },
  searchRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: colors.surfaceContainerLow,
    borderRadius: borderRadius.md,
    paddingHorizontal: spacing.md,
    height: 44,
    borderWidth: 1,
    borderColor: colors.outlineVariant,
    gap: 8,
  },
  searchInput: { flex: 1, fontSize: 14, color: colors.onSurface },
  skeletonList: { gap: spacing.sm },
  clientCard: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: colors.surfaceContainerLowest,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    ...shadows.sm,
  },
  clientLeft: { flexDirection: "row", alignItems: "center", gap: 12, flex: 1 },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primaryContainer,
    justifyContent: "center",
    alignItems: "center",
  },
  avatarText: { ...typography.titleSm, color: colors.onPrimaryContainer },
  clientInfo: { flex: 1, gap: 2 },
  clientName: { ...typography.bodySm, fontFamily: fonts.interBold, color: colors.onSurface },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 4 },
  clientPhone: { ...typography.metadata, color: colors.onSurfaceVariant, fontSize: 12 },
  clientMeta: { ...typography.metadata, color: colors.outline, fontSize: 11 },
  emptyTitle: { ...typography.titleSm, fontSize: 15, color: colors.onSurface },
  emptyText: { ...typography.bodySm, color: colors.onSurfaceVariant, textAlign: "center" },
  emptyCard: {
    alignItems: "center",
    justifyContent: "center",
    padding: spacing.xl,
    backgroundColor: colors.surfaceContainerLowest,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    borderColor: colors.borderWarm,
    gap: 6,
    marginTop: spacing.md,
  },
});
