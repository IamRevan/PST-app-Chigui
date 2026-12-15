import { useState, useEffect } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Alert,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { MaterialIcons } from "@expo/vector-icons";
import { ScreenWrapper } from "../../components/navigation/ScreenWrapper";
import { Button, Input, Card } from "../../components/ui";
import {
  colors, fonts,
  typography,
  spacing,
  borderRadius,
} from "../../lib/theme";
import { useInventario } from "../../lib/hooks/useInventario";
import { useCurrency } from "../../lib/currency";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

export const NuevaRecetaScreen = ({ navigation, route }) => {
  const recetaEditar = route?.params?.receta || null;
  const esEdicion = Boolean(recetaEditar?.id_receta);

  const { data: ingredientesDisponibles, loading } = useInventario();
  const { tasa } = useCurrency();
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [portions, setPortions] = useState("");
  const [precio, setPrecio] = useState("");
  const [ingredients, setIngredients] = useState([]);
  const [selectedIngredient, setSelectedIngredient] = useState(null);
  const [quantity, setQuantity] = useState("");
  const [showIngredientPicker, setShowIngredientPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  // Precarga los datos al editar un producto existente.
  useEffect(() => {
    if (recetaEditar) {
      setName(recetaEditar.nombre_receta || "");
      setDescription(recetaEditar.instrucciones || "");
      setPortions(String(recetaEditar.rendimiento || ""));
      setPrecio(
        recetaEditar.precio_sugerido != null ? String(recetaEditar.precio_sugerido) : ""
      );
      const ings = (recetaEditar.RecetaIngredientes || []).map((ri) => ({
        id_ingrediente: ri.id_ingrediente,
        nombre_ing: ri.Ingrediente?.nombre_ing || `Ingrediente #${ri.id_ingrediente}`,
        unidad_medida: ri.Ingrediente?.unidad_medida || "",
        quantity: parseFloat(ri.cantidad_requerida || 0),
      }));
      setIngredients(ings);
    }
  }, [recetaEditar]);

  const addIngredient = () => {
    const qtyNum = parseFloat(quantity);
    if (!selectedIngredient || !Number.isFinite(qtyNum) || qtyNum <= 0) {
      Alert.alert("Cantidad inválida", "Selecciona un ingrediente e ingresa una cantidad mayor a 0.");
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

  const removeIngredient = (id) => {
    setIngredients(ingredients.filter((i) => i.id_ingrediente !== id));
  };

  // Calcula el costo neto en USD normalizando la moneda de cada lote con la tasa BCV vigente.
  const calcularCosto = async () => {
    try {
      const res = await apiClient.get(ENDPOINTS.LOTES, { params: { limit: 500 } });
      const lotes = res.data?.data || [];

      const ultimoPorIng = new Map();
      for (const l of lotes) {
        const p = parseFloat(l.precio_compra_unitario);
        if (!Number.isFinite(p) || p <= 0) continue;
        const actual = ultimoPorIng.get(l.id_ingrediente);
        if (!actual || new Date(l.fecha_ingreso) > new Date(actual.fecha_ingreso)) {
          ultimoPorIng.set(l.id_ingrediente, l);
        }
      }

      const tasaUsd = parseFloat(tasa);
      let costo = 0;
      let sinPrecio = false;
      let faltaTasaParaBs = false;
      for (const i of ingredients) {
        const lote = ultimoPorIng.get(i.id_ingrediente);
        if (lote) {
          const precioRaw = parseFloat(lote.precio_compra_unitario);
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
          costo += (parseFloat(i.quantity) || 0) * precioUsd;
        } else {
          sinPrecio = true;
        }
      }

      setPrecio(costo > 0 ? costo.toFixed(2) : "");
      if (faltaTasaParaBs) {
        Alert.alert(
          "Tasa BCV requerida",
          "Hay lotes registrados en Bolívares. Sincroniza la tasa BCV para convertirlos a USD."
        );
      } else if (sinPrecio) {
        Alert.alert(
          "Costo calculado parcialmente",
          "Se calcularon los ingredientes con precio (normalizados a USD). Registra precios de compra en los lotes para el resto."
        );
      } else if (costo > 0) {
        Alert.alert("Costo calculado", "El costo neto en USD se calculó desde los lotes recientes.");
      } else {
        Alert.alert("Sin datos", "Registra precios de compra en los lotes para calcular el costo.");
      }
    } catch (err) {
      Alert.alert("Error", "No se pudo calcular el costo.");
    }
  };

  const handleSave = async () => {
    if (!name.trim() || ingredients.length === 0) {
      Alert.alert(
        "Campos requeridos",
        "Debes agregar un nombre y al menos un ingrediente",
      );
      return;
    }

    setSaving(true);
    try {
      const payload = {
        nombre_receta: name.trim(),
        instrucciones: description.trim(),
        rendimiento: portions || "1",
        precio_sugerido: parseFloat(precio) || null,
        ingredientes: ingredients.map((i) => ({
          id_ingrediente: i.id_ingrediente,
          cantidad_requerida: i.quantity,
        })),
      };

      if (esEdicion) {
        await apiClient.put(ENDPOINTS.RECETA_BY_ID(recetaEditar.id_receta), payload);
      } else {
        await apiClient.post(ENDPOINTS.RECETAS, payload);
      }

      Alert.alert(
        esEdicion ? "Producto actualizado" : "Producto guardado",
        `"${name}" se ${esEdicion ? "actualizó" : "creó"} exitosamente`,
        [{ text: "OK", onPress: () => navigation.goBack() }],
      );
    } catch (err) {
      Alert.alert("Error", err.message || "Hubo un error al guardar el producto");
    } finally {
      setSaving(false);
    }
  };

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
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            accessibilityRole="button"
            accessibilityLabel="Volver"
          >
            <MaterialIcons name="arrow-back" size={24} color={colors.onSurface} />
          </TouchableOpacity>
          <Text style={styles.title}>{esEdicion ? "Editar Producto" : "Nuevo Producto"}</Text>
          <View style={{ width: 44 }} />
        </View>

        <Input
          label="Nombre del producto"
          value={name}
          onChangeText={setName}
          placeholder="Ej: Pan de Jamón Tradicional"
        />
        <Input
          label="Descripción / Procedimiento"
          value={description}
          onChangeText={setDescription}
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
              <View style={{ flex: 1 }}>
                <Text style={styles.ingredientName}>{ing.nombre_ing}</Text>
                <Text style={styles.ingredientQty}>
                  {ing.quantity} {ing.unidad_medida}
                </Text>
              </View>
              <TouchableOpacity
                onPress={() => removeIngredient(ing.id_ingrediente)}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                accessibilityRole="button"
                accessibilityLabel={`Quitar ${ing.nombre_ing}`}
              >
                <MaterialIcons name="close" size={20} color={colors.error} />
              </TouchableOpacity>
            </View>
          </Card>
        ))}

        {showIngredientPicker ? (
          <Card variant="border" style={styles.pickerCard}>
            <Text style={styles.pickerLabel}>Selecciona un ingrediente</Text>
            {loading ? (
              <Text style={{ color: colors.onSurfaceVariant, padding: spacing.sm }}>Cargando ingredientes...</Text>
            ) : (
              <ScrollView style={styles.pickerList} nestedScrollEnabled keyboardShouldPersistTaps="handled">
                {ingredientesDisponibles
                  ?.filter(
                    (i) =>
                      !ingredients.find(
                        (x) => x.id_ingrediente === i.id_ingrediente,
                      ),
                  )
                  .map((ing) => (
                    <TouchableOpacity
                      key={ing.id_ingrediente}
                      style={[
                        styles.pickerItem,
                        selectedIngredient?.id_ingrediente ===
                          ing.id_ingrediente && styles.pickerItemSelected,
                      ]}
                      onPress={() => setSelectedIngredient(ing)}
                    >
                      <Text
                        style={[
                          styles.pickerItemText,
                          selectedIngredient?.id_ingrediente ===
                            ing.id_ingrediente && styles.pickerItemTextSelected,
                        ]}
                      >
                        {ing.nombre_ing}
                      </Text>
                      <Text style={styles.pickerItemUnit}>
                        {ing.unidad_medida}
                      </Text>
                    </TouchableOpacity>
                  ))}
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
                  style={{ flex: 1 }}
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
        <Input
          label="Porciones estimadas por tanda"
          value={portions}
          onChangeText={setPortions}
          placeholder="Ej: 12"
          keyboardType="numeric"
        />

        <Text style={styles.sectionTitle}>Costo neto del producto ($)</Text>
        <View style={styles.precioRow}>
          <View style={{ flex: 1 }}>
            <Input
              label="Costo neto"
              value={precio}
              onChangeText={setPrecio}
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
          Es el costo con el que se registrará el pedido. Puedes calcularlo desde los ingredientes o escribirlo manualmente.
        </Text>

        <View style={styles.saveRow}>
          <Button
            title="Cancelar"
            variant="outline"
            onPress={() => navigation.goBack()}
            disabled={saving}
            style={{ flex: 1 }}
          />
          <View style={{ width: spacing.sm }} />
          <Button
            title={saving ? "Guardando..." : "Guardar Producto"}
            variant="primary"
            onPress={handleSave}
            disabled={saving}
            style={{ flex: 1 }}
          />
        </View>
      </ScrollView>
      </KeyboardAvoidingView>
    </ScreenWrapper>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { padding: spacing.gutter, gap: spacing.md, paddingBottom: 40 },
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
    justifyContent: "center",
    alignItems: "flex-start",
  },
  title: { ...typography.titleSm, color: colors.onSurface },
  sectionTitle: {
    ...typography.labelBold,
    color: colors.onSurfaceVariant,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
  },
  ingredientCard: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.base,
  },
  ingredientRow: { flexDirection: "row", alignItems: "center" },
  ingredientName: {
    ...typography.bodyMd,
    color: colors.onSurface,
    fontFamily: fonts.interSemiBold,
  },
  ingredientQty: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    marginTop: 2,
  },
  pickerCard: { padding: spacing.md, maxHeight: 320 },
  pickerLabel: {
    ...typography.labelBold,
    color: colors.onSurfaceVariant,
    marginBottom: spacing.base,
  },
  pickerList: { maxHeight: 160 },
  pickerItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: spacing.base,
    paddingHorizontal: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.outlineVariant,
  },
  pickerItemSelected: {
    backgroundColor: colors.primaryContainer,
    borderRadius: borderRadius.md,
  },
  pickerItemText: { ...typography.bodyMd, color: colors.onSurface },
  pickerItemTextSelected: {
    color: colors.onPrimaryContainer,
    fontFamily: fonts.interSemiBold,
  },
  pickerItemUnit: { ...typography.metadata, color: colors.onSurfaceVariant },
  qtyRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.base,
    marginTop: spacing.sm,
  },
  addBtn: { height: 52 },
  precioRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: spacing.base,
  },
  calcularBtn: { height: 52, marginBottom: 2 },
  precioHint: {
    ...typography.metadata,
    color: colors.onSurfaceVariant,
    fontSize: 11,
    marginTop: -spacing.xs,
  },
  saveRow: { flexDirection: "row", marginTop: spacing.md },
});
