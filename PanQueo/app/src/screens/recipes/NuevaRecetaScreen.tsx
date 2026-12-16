import { useState, useEffect, useMemo } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { recetaCreateSchema, type RecetaCreateInput } from "@panqueo/shared";
import { ArrowLeft, X } from "lucide-react-native";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, Input, Card, FormInput, Icon, useToast } from "../../components/ui";
import {
  fonts,
  typography,
  spacing,
  borderRadius,
  tabularNums,
} from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface IngredienteRecetaPick {
  id_ingrediente: number;
  nombre_ing: string;
  unidad_medida: string;
}

export interface RecetaIngredienteFormItem extends IngredienteRecetaPick {
  quantity: number;
}

export interface RecetaEditable {
  id_receta?: number;
  nombre_receta?: string;
  instrucciones?: string;
  rendimiento?: number | string;
  precio_sugerido?: number | string | null;
  RecetaIngredientes?: Array<{
    id_ingrediente: number;
    cantidad_requerida: number | string;
    Ingrediente?: {
      nombre_ing?: string;
      unidad_medida?: string;
    };
  }>;
}

export interface NuevaRecetaScreenProps {
  navigation: any;
  route?: any;
}

export const NuevaRecetaScreen = ({ navigation, route }: NuevaRecetaScreenProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const recetaEditar: RecetaEditable | null = route?.params?.receta || null;
  const esEdicion = Boolean(recetaEditar?.id_receta);

  const { data: rawIngredientes, loading } = useInventario();
  const ingredientesDisponibles: IngredienteRecetaPick[] = Array.isArray(rawIngredientes)
    ? rawIngredientes
    : rawIngredientes?.ingredientes || [];
  const { tasa } = useCurrency();
  const {
    control,
    handleSubmit,
    getValues,
    setValue,
    reset,
    formState: { isSubmitting },
  } = useForm<RecetaCreateInput>({
    resolver: zodResolver(recetaCreateSchema) as Resolver<RecetaCreateInput>,
    defaultValues: {
      nombre_receta: "",
      instrucciones: "",
      rendimiento: "",
      precio_sugerido: null,
    },
  });
  const [ingredients, setIngredients] = useState<RecetaIngredienteFormItem[]>([]);
  const [selectedIngredient, setSelectedIngredient] = useState<IngredienteRecetaPick | null>(null);
  const [quantity, setQuantity] = useState<string>("");
  const [showIngredientPicker, setShowIngredientPicker] = useState<boolean>(false);

  useEffect(() => {
    if (recetaEditar) {
      reset({
        nombre_receta: recetaEditar.nombre_receta || "",
        instrucciones: recetaEditar.instrucciones || "",
        rendimiento: String(recetaEditar.rendimiento || ""),
        precio_sugerido:
          recetaEditar.precio_sugerido != null ? Number(recetaEditar.precio_sugerido) : null,
      });
      const ings: RecetaIngredienteFormItem[] = (recetaEditar.RecetaIngredientes || []).map((ri) => ({
        id_ingrediente: ri.id_ingrediente,
        nombre_ing: ri.Ingrediente?.nombre_ing || `Ingrediente #${ri.id_ingrediente}`,
        unidad_medida: ri.Ingrediente?.unidad_medida || "",
        quantity: parseFloat(String(ri.cantidad_requerida || 0)),
      }));
      setIngredients(ings);
    }
  }, [recetaEditar, reset]);

  const addIngredient = () => {
    const qtyNum = parseFloat(quantity);
    if (!selectedIngredient || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      showToast("Selecciona un ingrediente e ingresa una cantidad mayor a 0.", "error");
      return;
    }
    setIngredients([
      ...ingredients,
      { ...selectedIngredient, quantity: qtyNum },
    ]);
    setSelectedIngredient(null);
    setQuantity("");
    setShowIngredientPicker(false);
  };

  const removeIngredient = (id: number) => {
    setIngredients(ingredients.filter((i) => i.id_ingrediente !== id));
  };

  const calcularCosto = async () => {
    try {
      const res = await apiClient.get(ENDPOINTS.LOTES, { params: { limit: 500 } });
      const lotes = res.data?.data || [];

      const ultimoPorIng = new Map<number, any>();
      for (const l of lotes) {
        const p = parseFloat(String(l.precio_compra_unitario ?? ""));
        if (!Number.isFinite(p) || p <= 0) continue;
        const actual = ultimoPorIng.get(l.id_ingrediente);
        if (!actual || new Date(l.fecha_ingreso) > new Date(actual.fecha_ingreso)) {
          ultimoPorIng.set(l.id_ingrediente, l);
        }
      }

      const tasaUsd = parseFloat(String(tasa ?? ""));
      let costo = 0;
      let sinPrecio = false;
      let faltaTasaParaBs = false;
      for (const i of ingredients) {
        const lote = ultimoPorIng.get(i.id_ingrediente);
        if (lote) {
          const precioRaw = parseFloat(String(lote.precio_compra_unitario ?? ""));
          const monedaLote = String(lote.moneda || "USD").toUpperCase();
          let precioUsd = precioRaw;
          if (monedaLote === "BS" || monedaLote === "VES") {
            if (Number.isFinite(tasaUsd) && tasaUsd > 0) {
              precioUsd = precioRaw / tasaUsd;
            } else {
              faltaTasaParaBs = true;
              sinPrecio = true;
              continue;
            }
          }
          costo += (parseFloat(String(i.quantity)) || 0) * precioUsd;
        } else {
          sinPrecio = true;
        }
      }

      setValue("precio_sugerido", costo > 0 ? Number(costo.toFixed(2)) : null);
      if (faltaTasaParaBs) {
        showToast("Hay lotes en Bolívares. Sincroniza la tasa BCV para convertirlos a USD.", "info");
      } else if (sinPrecio) {
        showToast("Costo calculado parcialmente. Faltan precios de compra en algunos lotes.", "info");
      } else if (costo > 0) {
        showToast("Costo neto en USD calculado desde los lotes recientes.", "success");
      } else {
        showToast("Registra precios de compra en los lotes para calcular el costo.", "info");
      }
    } catch {
      showToast("No se pudo calcular el costo.", "error");
    }
  };

  const handleSave = handleSubmit(async (data) => {
    if (ingredients.length === 0) {
      showToast("Debes agregar al menos un ingrediente.", "error");
      return;
    }

    try {
      const payload = {
        nombre_receta: data.nombre_receta.trim(),
        instrucciones: data.instrucciones?.trim() || "",
        rendimiento: data.rendimiento || "1",
        precio_sugerido: data.precio_sugerido != null ? Number(data.precio_sugerido) : null,
        ingredientes: ingredients.map((i) => ({
          id_ingrediente: i.id_ingrediente,
          cantidad_requerida: i.quantity,
        })),
      };

      if (esEdicion && recetaEditar?.id_receta) {
        await apiClient.put(ENDPOINTS.RECETA_BY_ID(recetaEditar.id_receta), payload);
      } else {
        await apiClient.post(ENDPOINTS.RECETAS, payload);
      }

      showToast(`"${getValues("nombre_receta").trim()}" ${esEdicion ? "actualizado" : "creado"} exitosamente.`, "success");
      navigation.goBack();
    } catch (err: any) {
      showToast(err?.message || "Hubo un error al guardar el producto", "error");
    }
  });

  return (
    <ScreenWrapper>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.container}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
        >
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
            <Text style={styles.title}>{esEdicion ? "Editar Producto" : "Nuevo Producto"}</Text>
            <View style={styles.headerSpacer} />
          </View>

          <FormInput
            control={control}
            name="nombre_receta"
            label="Nombre del producto"
            placeholder="Ej: Pan de Jamón Tradicional"
          />
          <FormInput
            control={control}
            name="instrucciones"
            label="Descripción / Procedimiento"
            placeholder="Opcional: notas de horneado o preparación"
            multiline
          />

          <Text style={styles.sectionTitle}>Ingredientes Requeridos</Text>
          {ingredients.map((ing) => (
            <Card
              key={ing.id_ingrediente}
              variant="border"
              style={styles.ingredientCard}
            >
              <View style={styles.ingredientRow}>
                <View style={styles.ingredientInfo}>
                  <Text style={styles.ingredientName}>{ing.nombre_ing}</Text>
                  <Text style={styles.ingredientQty}>
                    {ing.quantity} {ing.unidad_medida}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => removeIngredient(ing.id_ingrediente)}
                  style={styles.removeBtn}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityRole="button"
                  accessibilityLabel={`Quitar ${ing.nombre_ing}`}
                >
                  <Icon icon={X} size={20} color={colors.error} />
                </TouchableOpacity>
              </View>
            </Card>
          ))}

          {showIngredientPicker ? (
            <Card variant="border" style={styles.pickerCard}>
              <Text style={styles.pickerLabel}>Selecciona un ingrediente</Text>
              {loading ? (
                <Text style={styles.pickerLoading}>Cargando ingredientes...</Text>
              ) : (
                <ScrollView style={styles.pickerList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                  {ingredientesDisponibles
                    ?.filter(
                      (i) =>
                        !ingredients.find(
                          (x) => x.id_ingrediente === i.id_ingrediente,
                        ),
                    )
                    .map((ing) => {
                      const selected = selectedIngredient?.id_ingrediente === ing.id_ingrediente;
                      return (
                        <TouchableOpacity
                          key={ing.id_ingrediente}
                          style={[
                            styles.pickerItem,
                            selected && styles.pickerItemSelected,
                          ]}
                          onPress={() => setSelectedIngredient(ing)}
                        >
                          <Text
                            style={[
                              styles.pickerItemText,
                              selected && styles.pickerItemTextSelected,
                            ]}
                          >
                            {ing.nombre_ing}
                          </Text>
                          <Text
                            style={[
                              styles.pickerItemUnit,
                              selected && styles.pickerItemUnitSelected,
                            ]}
                          >
                            {ing.unidad_medida}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </ScrollView>
              )}
              {selectedIngredient && (
                <View style={styles.qtyRow}>
                  <Input
                    label={`Cantidad en ${selectedIngredient.unidad_medida}`}
                    value={quantity}
                    onChangeText={setQuantity}
                    placeholder="0.0"
                    keyboardType="decimal-pad"
                    style={styles.qtyInput}
                  />
                  <Button
                    title="Añadir"
                    variant="primary"
                    onPress={addIngredient}
                    style={styles.addBtn}
                  />
                </View>
              )}
            </Card>
          ) : (
            <Button
              title="+ Agregar Ingrediente"
              variant="outline"
              onPress={() => setShowIngredientPicker(true)}
            />
          )}

          <Text style={styles.sectionTitle}>Rendimiento base</Text>
          <FormInput
            control={control}
            name="rendimiento"
            label="Porciones estimadas por tanda"
            placeholder="Ej: 12"
            keyboardType="numeric"
          />

          <Text style={styles.sectionTitle}>Costo neto del producto ($)</Text>
          <View style={styles.precioRow}>
            <View style={styles.precioInputWrap}>
              <FormInput
                control={control}
                name="precio_sugerido"
                label="Costo / precio USD"
                placeholder="0.00"
                keyboardType="decimal-pad"
              />
            </View>
            <Button
              title="Calcular"
              variant="outline"
              onPress={calcularCosto}
              style={styles.calcularBtn}
            />
          </View>
          <Text style={styles.precioHint}>
            Es el monto base en USD con el que se registrará el producto. Puedes calcularlo desde los ingredientes o escribirlo manualmente.
          </Text>

          <View style={styles.saveRow}>
            <Button
              title="Cancelar"
              variant="outline"
              onPress={() => navigation.goBack()}
              disabled={isSubmitting}
              style={styles.flexBtn}
            />
            <Button
              title={isSubmitting ? "Guardando..." : "Guardar Producto"}
              variant="primary"
              onPress={handleSave}
              loading={isSubmitting}
              disabled={isSubmitting}
              style={styles.flexBtn}
            />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
};

const createStyles = (colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    container: { flex: 1, backgroundColor: colors.surface },
    content: { padding: spacing.gutter, gap: spacing.sm, paddingBottom: 40 },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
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
    headerSpacer: { width: 44 },
    title: { ...typography.titleSm, color: colors.onSurface },
    sectionTitle: {
      ...typography.labelBold,
      color: colors.primary,
      fontSize: 12,
      textTransform: "uppercase",
      marginTop: spacing.sm,
      marginBottom: spacing.xs,
    },
    ingredientCard: {
      paddingVertical: spacing.sm,
      paddingHorizontal: spacing.md,
      borderRadius: borderRadius.xl,
    },
    ingredientRow: { flexDirection: "row", alignItems: "center", gap: spacing.base },
    ingredientInfo: { flex: 1 },
    ingredientName: {
      ...typography.bodyMd,
      color: colors.onSurface,
      fontFamily: fonts.interSemiBold,
    },
    ingredientQty: {
      ...typography.metadata,
      ...tabularNums,
      color: colors.onSurfaceVariant,
      marginTop: 2,
    },
    removeBtn: {
      width: 44,
      height: 44,
      justifyContent: "center",
      alignItems: "center",
    },
    pickerCard: {
      padding: spacing.md,
      maxHeight: 340,
      borderRadius: borderRadius.xl,
    },
    pickerLabel: {
      ...typography.labelBold,
      color: colors.onSurfaceVariant,
      marginBottom: spacing.base,
    },
    pickerLoading: {
      ...typography.bodySm,
      color: colors.onSurfaceVariant,
      padding: spacing.sm,
    },
    pickerList: { maxHeight: 160 },
    pickerItem: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      minHeight: 44,
      paddingVertical: spacing.base,
      paddingHorizontal: spacing.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.borderWarm,
    },
    pickerItemSelected: {
      backgroundColor: colors.primaryContainer,
      borderRadius: borderRadius.md,
    },
    pickerItemText: { ...typography.bodyMd, color: colors.onSurface },
    pickerItemTextSelected: {
      color: colors.onPrimaryContainer,
      fontFamily: fonts.interBold,
    },
    pickerItemUnit: { ...typography.metadata, color: colors.onSurfaceVariant },
    pickerItemUnitSelected: { color: colors.onPrimaryContainer },
    qtyRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: spacing.base,
      marginTop: spacing.sm,
    },
    qtyInput: { flex: 1, marginBottom: 0 },
    addBtn: { minHeight: 48 },
    precioRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: spacing.base,
    },
    precioInputWrap: { flex: 1 },
    calcularBtn: { minHeight: 48, marginBottom: spacing.md },
    precioHint: {
      ...typography.metadata,
      color: colors.onSurfaceVariant,
      fontSize: 11,
      marginTop: -spacing.xs,
    },
    saveRow: { flexDirection: "row", gap: spacing.base, marginTop: spacing.md },
    flexBtn: { flex: 1 },
  });
