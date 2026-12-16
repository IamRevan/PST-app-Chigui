import { useState, useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { useForm, type Resolver } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { ingredienteCreateSchema, type IngredienteCreateInput } from "@panqueo/shared";
import { Button, ErrorMessage, FormInput, Sheet, useToast } from "../../components/ui";
import { spacing } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { useCrearIngredienteMutation } from "../../lib/hooks/useInventario";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface NuevoIngredienteModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export const NuevoIngredienteModal = ({
  visible,
  onClose,
  onSuccess,
}: NuevoIngredienteModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<IngredienteCreateInput>({
    resolver: zodResolver(ingredienteCreateSchema) as Resolver<IngredienteCreateInput>,
    defaultValues: {
      nombre_ing: "",
      unidad_medida: "",
      stock_minimo: 0,
      categoria: "",
    },
  });
  const [error, setError] = useState<string | null>(null);
  const crearIngredienteMutation = useCrearIngredienteMutation();

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      await crearIngredienteMutation.mutateAsync({
        nombre_ing: data.nombre_ing.trim(),
        unidad_medida: data.unidad_medida.trim(),
        stock_minimo: Number(data.stock_minimo) || 0,
        categoria: data.categoria?.trim() || null,
      });
      reset();
      showToast("Ingrediente creado con éxito.", "success");
      onSuccess?.();
      onClose();
    } catch (err: any) {
      const msg = err?.message || "No se pudo crear el ingrediente";
      setError(msg);
      showToast(msg, "error");
    }
  });

  return (
    <Sheet visible={visible} onClose={onClose} title="Nuevo Ingrediente" scrollable>
      <View style={styles.content}>
        <ErrorMessage message={error} />
        <FormInput
          control={control}
          name="nombre_ing"
          label="Nombre del ingrediente"
          placeholder="Ej: Esencia de Vainilla"
        />
        <FormInput
          control={control}
          name="unidad_medida"
          label="Unidad de medida"
          placeholder="Ej: L, kg, unidades"
        />
        <FormInput
          control={control}
          name="stock_minimo"
          label="Stock mínimo (opcional)"
          placeholder="0"
          keyboardType="decimal-pad"
        />
        <FormInput
          control={control}
          name="categoria"
          label="Categoría (opcional)"
          placeholder="Ej: Lácteos"
        />
        <Button
          title={isSubmitting ? "Guardando..." : "Guardar Ingrediente"}
          variant="primary"
          onPress={onSubmit}
          loading={isSubmitting}
          disabled={isSubmitting}
          style={styles.submit}
        />
      </View>
    </Sheet>
  );
};

const createStyles = (_colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    content: { gap: spacing.base, paddingBottom: spacing.lg },
    submit: { marginTop: spacing.xs },
  });
