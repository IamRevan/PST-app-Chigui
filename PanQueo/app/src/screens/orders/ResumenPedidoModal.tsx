import { useState, useEffect, useMemo, type ComponentProps } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  TextInput,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { Button, Input } from "../../components/ui";
import { SheetModal, CenterModal } from "../../components/ui/Modal";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";
import { hoyLocalISO } from "../../lib/utils/constants";
import { useCurrency } from "../../lib/currency";
import { useClientes } from "../../lib/hooks/useClientes";
import { useCrearPedidoMutation } from "../../lib/hooks/usePedidos";
import type { SelectedRecetaItem } from "./NuevoPedidoScreen";

type ThemeColors = ReturnType<typeof useTheme>["colors"];
type MaterialIconName = ComponentProps<typeof MaterialIcons>["name"];
type EstadoPago = "Pendiente" | "Abonado" | "Pagado";

interface ResumenPedidoModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (pedido: any) => void;
  selected?: SelectedRecetaItem[];
  total?: number;
  initialClienteId?: string | number;
}

interface ClienteSelectorItem {
  id_cliente: number;
  nombre?: string;
  apellido?: string;
  cedula?: string;
  telefono?: string;
}

interface StockFaltanteItem {
  ingrediente: string;
  receta: string;
  requerido: number;
  disponible: number;
}

interface EstadoPagoOpt {
  key: EstadoPago;
  label: string;
  icon: MaterialIconName;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const getErrorMessage = (err: unknown, fallback: string): string =>
  (err as { message?: string } | null)?.message || fallback;

const ESTADOS_PAGO_OPTS: EstadoPagoOpt[] = [
  { key: "Pendiente", label: "Pendiente", icon: "pending" },
  { key: "Abonado", label: "Abonado", icon: "payments" },
  { key: "Pagado", label: "Pagado", icon: "check-circle" },
];

export const ResumenPedidoModal = ({
  visible,
  onClose,
  onSuccess,
  selected = [],
  total = 0,
  initialClienteId = "",
}: ResumenPedidoModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [clienteId, setClienteId] = useState<string>(
    initialClienteId ? String(initialClienteId) : "",
  );
  const [delivery, setDelivery] = useState(false);
  const [direccion, setDireccion] = useState("");
  const [fechaEntrega, setFechaEntrega] = useState(() => hoyLocalISO(1));
  const [estadoPago, setEstadoPago] = useState<EstadoPago>("Pendiente");
  const [montoAbonado, setMontoAbonado] = useState("");
  const [saving, setSaving] = useState(false);
  const [validatingStock, setValidatingStock] = useState(false);
  const [stockFaltantes, setStockFaltantes] = useState<StockFaltanteItem[] | null>(null);
  const crearPedidoMutation = useCrearPedidoMutation();

  const [showClienteSelector, setShowClienteSelector] = useState(false);
  const [clienteSearch, setClienteSearch] = useState("");

  useEffect(() => {
    if (visible) {
      if (initialClienteId) setClienteId(String(initialClienteId));
      setFechaEntrega(hoyLocalISO(1));
      setStockFaltantes(null);
      setShowClienteSelector(false);
    }
  }, [visible, initialClienteId]);

  const { format, formatDual } = useCurrency();
  const { data: rawClientes } = useClientes();
  const clientes: ClienteSelectorItem[] = Array.isArray(rawClientes)
    ? rawClientes
    : (rawClientes as { clientes?: ClienteSelectorItem[] } | null)?.clientes || [];

  const clienteSeleccionado = clientes.find(
    (c) => String(c.id_cliente) === String(clienteId),
  );

  const clientesFiltrados = clientes.filter((c) => {
    if (!clienteSearch.trim()) return true;
    const texto = clienteSearch.toLowerCase();
    const nombre = `${c.nombre || ""} ${c.apellido || ""}`.toLowerCase();
    return (
      nombre.includes(texto) ||
      String(c.cedula || "").toLowerCase().includes(texto) ||
      String(c.telefono || "").includes(texto)
    );
  });

  const seleccionarCliente = (c: ClienteSelectorItem) => {
    setClienteId(String(c.id_cliente));
    setShowClienteSelector(false);
    setClienteSearch("");
  };

  const verificarStockPreventivo = async (): Promise<StockFaltanteItem[]> => {
    setValidatingStock(true);
    try {
      const detallesPayload = selected.map((item) => ({
        id_receta: item.id_receta,
        cantidad: item.cantidad,
      }));

      try {
        const res = await apiClient.post(ENDPOINTS.PEDIDOS_VALIDAR_STOCK, {
          detalles: detallesPayload,
        });
        const body = (res.data?.data ?? res.data ?? {}) as {
          suficiente?: boolean;
          faltantes?: Array<{
            id_ingrediente?: number;
            ingrediente?: string;
            nombre?: string;
            receta?: string;
            recetas?: string[];
            requerido?: number | string;
            disponible?: number | string;
          }>;
        };
        const listaFaltantes = Array.isArray(body.faltantes) ? body.faltantes : [];
        if (body.suficiente === false || listaFaltantes.length > 0) {
          return listaFaltantes.map((f) => ({
            ingrediente: f.ingrediente || f.nombre || `Ingrediente #${f.id_ingrediente}`,
            receta: f.receta || (Array.isArray(f.recetas) ? f.recetas.join(", ") : "Pedido combinado"),
            requerido: toNum(f.requerido),
            disponible: toNum(f.disponible),
          }));
        }
        return [];
      } catch (err) {
        const status = (err as { status?: number } | null)?.status;
        if (status && status !== 404 && status !== 405 && status !== 501) {
          throw err;
        }
      }

      const checks = await Promise.all(
        selected.map(async (item) => {
          const res = await apiClient.get(
            ENDPOINTS.RECETA_VERIFICAR_STOCK(item.id_receta),
          );
          const detalles = (res.data?.data?.detalles || res.data?.detalles || []) as Array<{
            id_ingrediente?: number;
            ingrediente?: string;
            requerido?: number | string;
            disponible?: number | string;
          }>;
          return {
            receta: item.nombre_receta || `Receta #${item.id_receta}`,
            cantidad: item.cantidad,
            detalles,
          };
        }),
      );

      const acumulado = new Map<
        string,
        { ingrediente: string; recetas: string[]; requerido: number; disponible: number }
      >();
      checks.forEach(({ receta, cantidad, detalles }) => {
        detalles.forEach((x) => {
          const key = x.id_ingrediente != null ? String(x.id_ingrediente) : String(x.ingrediente);
          const req = cantidad * toNum(x.requerido);
          const disp = toNum(x.disponible);
          const actual = acumulado.get(key);
          if (actual) {
            actual.requerido += req;
            if (!actual.recetas.includes(receta)) actual.recetas.push(receta);
          } else {
            acumulado.set(key, {
              ingrediente: x.ingrediente || `Ingrediente #${x.id_ingrediente}`,
              recetas: [receta],
              requerido: req,
              disponible: disp,
            });
          }
        });
      });

      const faltantes: StockFaltanteItem[] = [];
      acumulado.forEach((item) => {
        if (item.requerido > item.disponible) {
          faltantes.push({
            ingrediente: item.ingrediente,
            receta: item.recetas.join(", "),
            requerido: Number(item.requerido.toFixed(3)),
            disponible: item.disponible,
          });
        }
      });

      return faltantes;
    } finally {
      setValidatingStock(false);
    }
  };

  const handleSubmit = async () => {
    if (!clienteId) {
      Alert.alert("Cliente requerido", "Selecciona un cliente para registrar el pedido.");
      return;
    }
    if (!fechaEntrega.trim()) {
      Alert.alert("Fecha requerida", "Indica la fecha programada de entrega.");
      return;
    }
    if (estadoPago === "Abonado") {
      const ab = parseFloat(String(montoAbonado).replace(",", "."));
      if (!Number.isFinite(ab) || ab <= 0) {
        Alert.alert("Abono inválido", "Ingresa un monto abonado mayor a 0.");
        return;
      }
      if (total > 0 && ab > total) {
        Alert.alert("Abono excedido", "El abono no puede superar el total del pedido.");
        return;
      }
    }

    try {
      const faltantes = await verificarStockPreventivo();
      if (faltantes.length > 0) {
        setStockFaltantes(faltantes);
        return;
      }
    } catch (err) {
      Alert.alert(
        "No se pudo verificar el stock",
        getErrorMessage(err, "Revisa tu conexión e intenta de nuevo."),
      );
      return;
    }

    setSaving(true);
    try {
      const detalles = selected.map((p) => ({
        id_receta: p.id_receta,
        cantidad: p.cantidad,
        precio_unitario: p.precio_unitario != null ? p.precio_unitario : p.precio_sugerido || 0,
      }));

      const abonoNum =
        estadoPago === "Pagado"
          ? total
          : estadoPago === "Abonado"
            ? parseFloat(String(montoAbonado).replace(",", ".")) || 0
            : 0;

      const payload = {
        id_cliente: Number(clienteId),
        fecha_entrega: fechaEntrega.trim(),
        estado_pago: estadoPago,
        monto_abonado: abonoNum,
        costo_total: total,
        es_delivery: delivery,
        direccion_delivery: delivery ? direccion.trim() : null,
        observaciones: `Pedido de ${selected.length} recetas`,
        detalles,
      };

      const res = await crearPedidoMutation.mutateAsync(payload);
      onSuccess?.(res.data?.data);
    } catch (err) {
      Alert.alert("Error al guardar", getErrorMessage(err, "No se pudo crear el pedido"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <SheetModal
        visible={visible && !showClienteSelector && !stockFaltantes}
        onClose={onClose}
        title="Confirmar Pedido"
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={styles.sectionHeader}>Resumen de Productos</Text>
          {selected.map((p) => {
            const precioU = toNum(
              p.precio_unitario != null ? p.precio_unitario : p.precio_sugerido,
            );
            return (
              <View key={p.id_receta} style={styles.resumenRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.resumenName}>{p.nombre_receta}</Text>
                  <Text style={styles.resumenQty}>
                    {p.cantidad} × {formatDual(precioU)}
                  </Text>
                </View>
                <Text style={styles.resumenPrice}>{formatDual(precioU * p.cantidad)}</Text>
              </View>
            );
          })}

          <View style={styles.totalRow}>
            <Text style={styles.totalText}>Total General</Text>
            <Text style={styles.totalValue}>{formatDual(total)}</Text>
          </View>

          <Text style={styles.sectionHeader}>Cliente</Text>
          <TouchableOpacity
            style={styles.clienteBtn}
            onPress={() => setShowClienteSelector(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel="Seleccionar cliente"
          >
            <View style={styles.clienteBtnLeft}>
              <MaterialIcons name="person" size={20} color={colors.primary} />
              <Text
                style={[
                  styles.clienteBtnText,
                  !clienteSeleccionado && styles.clienteBtnPlaceholder,
                ]}
                numberOfLines={1}
              >
                {clienteSeleccionado
                  ? `${clienteSeleccionado.nombre} ${clienteSeleccionado.apellido || ""}`.trim()
                  : "Toca para seleccionar cliente..."}
              </Text>
            </View>
            <MaterialIcons name="chevron-right" size={20} color={colors.outline} />
          </TouchableOpacity>

          <Input
            label="Fecha programada de entrega"
            value={fechaEntrega}
            onChangeText={setFechaEntrega}
            placeholder="YYYY-MM-DD"
          />

          <TouchableOpacity
            style={styles.checkRow}
            onPress={() => setDelivery(!delivery)}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: delivery }}
          >
            <MaterialIcons
              name={delivery ? "check-box" : "check-box-outline-blank"}
              size={22}
              color={delivery ? colors.primary : colors.outline}
            />
            <Text style={styles.checkLabel}>¿Requiere entrega a domicilio (delivery)?</Text>
          </TouchableOpacity>

          {delivery && (
            <Input
              label="Dirección de entrega"
              value={direccion}
              onChangeText={setDireccion}
              placeholder="Calle, punto de referencia o sector..."
            />
          )}

          <Text style={styles.sectionHeader}>Estado del Pago</Text>
          <View style={styles.pagoOptionsRow}>
            {ESTADOS_PAGO_OPTS.map((opt) => {
              const active = estadoPago === opt.key;
              return (
                <TouchableOpacity
                  key={opt.key}
                  style={[styles.pagoBtn, active && styles.pagoBtnActive]}
                  onPress={() => setEstadoPago(opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <MaterialIcons
                    name={opt.icon}
                    size={16}
                    color={active ? colors.onPrimaryContainer : colors.onSurfaceVariant}
                  />
                  <Text style={[styles.pagoBtnText, active && styles.pagoBtnTextActive]}>
                    {opt.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {estadoPago === "Abonado" && (
            <View style={{ marginTop: 4 }}>
              <Input
                label="Monto abonado ($)"
                value={montoAbonado}
                onChangeText={setMontoAbonado}
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            </View>
          )}

          <Button
            title={
              validatingStock
                ? "Verificando Stock FIFO..."
                : saving
                  ? "Guardando Pedido..."
                  : `Confirmar Pedido (${format(total)})`
            }
            variant="primary"
            onPress={handleSubmit}
            disabled={saving || validatingStock}
            style={styles.submitBtn}
          />
        </ScrollView>
      </SheetModal>

      {/* Selector de Clientes */}
      <SheetModal
        visible={visible && showClienteSelector}
        onClose={() => setShowClienteSelector(false)}
        title="Seleccionar Cliente"
      >
        <View style={styles.selectorContainer}>
          <View style={styles.selectorSearch}>
            <MaterialIcons name="search" size={20} color={colors.onSurfaceVariant} />
            <TextInput
              style={styles.selectorInput}
              placeholder="Buscar por nombre, CI o teléfono..."
              placeholderTextColor={colors.outline}
              value={clienteSearch}
              onChangeText={setClienteSearch}
            />
          </View>
          <ScrollView style={{ maxHeight: 360 }} keyboardShouldPersistTaps="handled">
            {clientesFiltrados.map((c) => {
              const active = String(c.id_cliente) === String(clienteId);
              return (
                <TouchableOpacity
                  key={c.id_cliente}
                  style={[styles.clientOption, active && styles.clientOptionActive]}
                  onPress={() => seleccionarCliente(c)}
                >
                  <View style={styles.clientAvatar}>
                    <Text style={styles.clientAvatarText}>
                      {(c.nombre || "?").charAt(0).toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.clientName}>
                      {c.nombre} {c.apellido || ""}
                    </Text>
                    <Text style={styles.clientMeta}>
                      CI: {c.cedula || "—"} · Tel: {c.telefono || "—"}
                    </Text>
                  </View>
                  {active && <MaterialIcons name="check" size={20} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </SheetModal>

      {/* Error de Stock FIFO */}
      <CenterModal
        visible={Boolean(stockFaltantes)}
        onClose={() => setStockFaltantes(null)}
        title="Stock Insuficiente (FIFO)"
      >
        <View style={styles.stockErrorHeader}>
          <MaterialIcons name="warning-amber" size={24} color={colors.error} />
          <Text style={styles.stockErrorDesc}>
            No hay suficientes materias primas en el inventario para procesar las cantidades
            solicitadas:
          </Text>
        </View>
        <ScrollView style={{ maxHeight: 220, marginVertical: spacing.sm }}>
          {(stockFaltantes || []).map((f, i) => (
            <View key={i} style={styles.stockErrorCard}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <MaterialIcons name="remove-shopping-cart" size={16} color={colors.error} />
                <Text style={styles.stockErrorIng}>{f.ingrediente}</Text>
              </View>
              <Text style={styles.stockErrorReceta}>Para: {f.receta}</Text>
              <Text style={styles.stockErrorNumbers}>
                Disponible: {f.disponible} · Requerido: {f.requerido}
              </Text>
            </View>
          ))}
        </ScrollView>
        <Button
          title="Revisar Cantidades"
          variant="primary"
          onPress={() => setStockFaltantes(null)}
          style={{ marginTop: spacing.xs }}
        />
      </CenterModal>
    </>
  );
};

const createStyles = (colors: ThemeColors, _isDark?: boolean) =>
  StyleSheet.create({
    container: { maxHeight: 540 },
    content: { paddingBottom: spacing.xl, gap: spacing.sm },
    sectionHeader: {
      ...typography.labelBold,
      fontSize: 11.5,
      color: colors.primary,
      textTransform: "uppercase",
      marginTop: spacing.xs,
    },
    resumenRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    resumenName: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
    },
    resumenQty: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    resumenPrice: {
      ...typography.labelBold,
      ...tabularNums,
      color: colors.onSurface,
      fontSize: 13,
    },
    totalRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 12,
      backgroundColor: colors.pillBg,
      borderWidth: 1,
      borderColor: colors.metricBorder1,
      paddingHorizontal: 14,
      borderRadius: borderRadius.lg,
      marginVertical: 4,
    },
    totalText: { ...typography.labelBold, color: colors.onSurface, fontSize: 14 },
    totalValue: {
      ...typography.headlineMd,
      ...tabularNums,
      color: colors.primary,
      fontSize: 16,
    },
    clienteBtn: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 48,
    },
    clienteBtnLeft: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    clienteBtnText: {
      ...typography.bodySm,
      color: colors.onSurface,
      fontFamily: fonts.interMedium,
      flex: 1,
    },
    clienteBtnPlaceholder: { color: colors.outline },
    checkRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 44,
      paddingVertical: 6,
    },
    checkLabel: { ...typography.bodySm, color: colors.onSurface, fontSize: 13.5, flex: 1 },
    pagoOptionsRow: { flexDirection: "row", gap: 8 },
    pagoBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minHeight: 44,
      borderRadius: borderRadius.lg,
      backgroundColor: colors.surfaceContainerLow,
      borderWidth: 1,
      borderColor: colors.borderWarm,
      paddingHorizontal: 6,
    },
    pagoBtnActive: {
      backgroundColor: colors.primaryContainer,
      borderColor: colors.primaryContainer,
    },
    pagoBtnText: {
      ...typography.labelCaption,
      fontSize: 11.5,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurfaceVariant,
    },
    pagoBtnTextActive: {
      color: colors.onPrimaryContainer,
      fontFamily: fonts.interBold,
    },
    submitBtn: { marginTop: spacing.md },
    selectorContainer: { gap: spacing.sm, paddingBottom: spacing.lg },
    selectorSearch: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      backgroundColor: colors.surfaceContainerLow,
      borderRadius: borderRadius.lg,
      paddingHorizontal: spacing.md,
      minHeight: 46,
      borderWidth: 1,
      borderColor: colors.borderWarm,
    },
    selectorInput: { flex: 1, fontSize: 14, color: colors.onSurface },
    clientOption: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      minHeight: 56,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    clientOptionActive: { backgroundColor: colors.pillBg },
    clientAvatar: {
      width: 36,
      height: 36,
      borderRadius: 18,
      backgroundColor: colors.primaryContainer,
      justifyContent: "center",
      alignItems: "center",
    },
    clientAvatarText: {
      ...typography.labelBold,
      color: colors.onPrimaryContainer,
      fontSize: 14,
    },
    clientName: {
      ...typography.bodySm,
      fontFamily: fonts.interSemiBold,
      color: colors.onSurface,
    },
    clientMeta: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      fontSize: 11.5,
    },
    stockErrorHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
      marginBottom: spacing.xs,
    },
    stockErrorDesc: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      fontSize: 13,
      flex: 1,
    },
    stockErrorCard: {
      backgroundColor: colors.errorContainer,
      borderWidth: 1,
      borderColor: colors.metricBorder2,
      padding: 12,
      borderRadius: borderRadius.lg,
      marginBottom: 8,
      gap: 3,
    },
    stockErrorIng: {
      ...typography.labelBold,
      color: colors.onErrorContainer,
      fontSize: 13.5,
    },
    stockErrorReceta: {
      ...typography.metadata,
      color: colors.onErrorContainer,
      fontSize: 11.5,
    },
    stockErrorNumbers: {
      ...typography.labelCaption,
      ...tabularNums,
      color: colors.onErrorContainer,
      fontFamily: fonts.interSemiBold,
      fontSize: 12,
      marginTop: 2,
    },
  });
