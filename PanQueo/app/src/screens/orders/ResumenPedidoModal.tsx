import { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  TextInput,
} from "react-native";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { pedidoCreateSchema, type PedidoCreateInput } from "@panqueo/shared";
import {
  Clock,
  Banknote,
  CheckCircle2,
  User,
  ChevronRight,
  CheckSquare,
  Square,
  Search,
  Check,
  AlertTriangle,
  ShoppingCart,
} from "lucide-react-native";
import { Button, FormInput, Icon, Sheet, useToast } from "../../components/ui";
import type { LucideIcon } from "../../components/ui";
import { CenterModal } from "../../components/ui/Modal";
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
  icon: LucideIcon;
}

const toNum = (v: unknown): number => parseFloat(String(v ?? 0)) || 0;

const getErrorMessage = (err: unknown, fallback: string): string =>
  (err as { message?: string } | null)?.message || fallback;

const ESTADOS_PAGO_OPTS: EstadoPagoOpt[] = [
  { key: "Pendiente", label: "Pendiente", icon: Clock },
  { key: "Abonado", label: "Abonado", icon: Banknote },
  { key: "Pagado", label: "Pagado", icon: CheckCircle2 },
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
  const { showToast } = useToast();

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<PedidoCreateInput>({
    resolver: zodResolver(pedidoCreateSchema) as Resolver<PedidoCreateInput>,
    defaultValues: {
      id_cliente: initialClienteId ? Number(initialClienteId) : 0,
      fecha_entrega: hoyLocalISO(1),
      estado_pago: "Pendiente",
      monto_abonado: 0,
      es_delivery: false,
      direccion_delivery: "",
      detalles: [],
    },
  });

  const clienteId = watch("id_cliente");
  const delivery = Boolean(watch("es_delivery"));
  const estadoPago = (watch("estado_pago") || "Pendiente") as EstadoPago;
  const [validatingStock, setValidatingStock] = useState(false);
  const [stockFaltantes, setStockFaltantes] = useState<StockFaltanteItem[] | null>(null);
  const crearPedidoMutation = useCrearPedidoMutation();

  const [showClienteSelector, setShowClienteSelector] = useState(false);
  const [clienteSearch, setClienteSearch] = useState("");

  useEffect(() => {
    const detalles = selected.map((p) => ({
      id_receta: p.id_receta,
      cantidad: p.cantidad,
      precio_unitario: toNum(p.precio_unitario != null ? p.precio_unitario : p.precio_sugerido),
    }));
    setValue("detalles", detalles);
    setValue("costo_total", total);
  }, [selected, total, setValue]);

  useEffect(() => {
    if (visible) {
      if (initialClienteId) setValue("id_cliente", Number(initialClienteId));
      setValue("fecha_entrega", hoyLocalISO(1));
      setStockFaltantes(null);
      setShowClienteSelector(false);
    }
  }, [visible, initialClienteId, setValue]);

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
    setValue("id_cliente", c.id_cliente, { shouldValidate: true });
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

  const onSubmitPedido = handleSubmit(
    async (data) => {
      if (estadoPago === "Abonado") {
        const ab = Number(data.monto_abonado ?? 0);
        if (!Number.isFinite(ab) || ab <= 0) {
          showToast("Ingresa un monto abonado mayor a 0.", "error");
          return;
        }
        if (total > 0 && ab > total) {
          showToast("El abono no puede superar el total del pedido.", "error");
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
        showToast(getErrorMessage(err, "No se pudo verificar el stock."), "error");
        return;
      }

      try {
        const abonoNum =
          estadoPago === "Pagado"
            ? total
            : estadoPago === "Abonado"
              ? Number(data.monto_abonado ?? 0)
              : 0;

        const payload = {
          id_cliente: Number(data.id_cliente),
          fecha_entrega: data.fecha_entrega.trim(),
          estado_pago: estadoPago,
          monto_abonado: abonoNum,
          costo_total: total,
          es_delivery: delivery,
          direccion_delivery: delivery ? data.direccion_delivery?.trim() || null : null,
          observaciones: `Pedido de ${selected.length} recetas`,
          detalles: data.detalles,
        };

        const res = await crearPedidoMutation.mutateAsync(payload);
        showToast("Pedido creado con éxito.", "success");
        reset();
        onSuccess?.(res.data?.data);
      } catch (err) {
        showToast(getErrorMessage(err, "No se pudo crear el pedido"), "error");
      }
    },
    (errs) => {
      const firstErr =
        errs.id_cliente?.message ||
        errs.fecha_entrega?.message ||
        errs.monto_abonado?.message ||
        "Revisa los campos del pedido.";
      showToast(firstErr, "error");
    },
  );

  return (
    <>
      <Sheet
        visible={visible && !showClienteSelector && !stockFaltantes}
        onClose={onClose}
        title="Confirmar Pedido"
        scrollable
      >
        <View style={styles.content}>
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
              <Icon icon={User} size={20} color={colors.primary} />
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
            <Icon icon={ChevronRight} size={20} color={colors.outline} />
          </TouchableOpacity>

          <FormInput
            control={control}
            name="fecha_entrega"
            label="Fecha programada de entrega"
            placeholder="YYYY-MM-DD"
          />

          <TouchableOpacity
            style={styles.checkRow}
            onPress={() => setValue("es_delivery", !delivery)}
            activeOpacity={0.7}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: delivery }}
          >
            <Icon
              icon={delivery ? CheckSquare : Square}
              size={22}
              color={delivery ? colors.primary : colors.outline}
            />
            <Text style={styles.checkLabel}>¿Requiere entrega a domicilio (delivery)?</Text>
          </TouchableOpacity>

          {delivery && (
            <FormInput
              control={control}
              name="direccion_delivery"
              label="Dirección de entrega"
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
                  onPress={() => setValue("estado_pago", opt.key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Icon
                    icon={opt.icon}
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
              <FormInput
                control={control}
                name="monto_abonado"
                label="Monto abonado ($)"
                keyboardType="decimal-pad"
                placeholder="0.00"
              />
            </View>
          )}

          <Button
            title={
              validatingStock
                ? "Verificando Stock FIFO..."
                : isSubmitting
                  ? "Guardando Pedido..."
                  : `Confirmar Pedido (${format(total)})`
            }
            variant="primary"
            onPress={onSubmitPedido}
            loading={isSubmitting || validatingStock}
            disabled={isSubmitting || validatingStock}
            style={styles.submitBtn}
          />
        </View>
      </Sheet>

      {/* Selector de Clientes */}
      <Sheet
        visible={visible && showClienteSelector}
        onClose={() => setShowClienteSelector(false)}
        title="Seleccionar Cliente"
      >
        <View style={styles.selectorContainer}>
          <View style={styles.selectorSearch}>
            <Icon icon={Search} size={20} color={colors.onSurfaceVariant} />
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
                  {active && <Icon icon={Check} size={20} color={colors.primary} />}
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        </View>
      </Sheet>

      {/* Error de Stock FIFO */}
      <CenterModal
        visible={Boolean(stockFaltantes)}
        onClose={() => setStockFaltantes(null)}
        title="Stock Insuficiente (FIFO)"
      >
        <View style={styles.stockErrorHeader}>
          <Icon icon={AlertTriangle} size={24} color={colors.error} />
          <Text style={styles.stockErrorDesc}>
            No hay suficientes materias primas en el inventario para procesar las cantidades
            solicitadas:
          </Text>
        </View>
        <ScrollView style={{ maxHeight: 220, marginVertical: spacing.sm }}>
          {(stockFaltantes || []).map((f, i) => (
            <View key={i} style={styles.stockErrorCard}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Icon icon={ShoppingCart} size={16} color={colors.error} />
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
