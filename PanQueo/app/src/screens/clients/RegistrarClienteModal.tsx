import { useState, useMemo } from "react";
import { View, StyleSheet } from "react-native";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { clienteCreateSchema, type ClienteCreateInput } from "@panqueo/shared";
import { Button, ErrorMessage, FormInput, Sheet, useToast } from "../../components/ui";
import { spacing } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

type ThemeColors = ReturnType<typeof useTheme>["colors"];

export interface ClienteFormValues {
  nombre: string;
  apellido: string;
  cedula: string;
  telefono: string;
  direccion: string;
}

export interface RegistrarClienteModalProps {
  visible: boolean;
  onClose: () => void;
  onSuccess?: (form: ClienteFormValues) => void;
}

export const RegistrarClienteModal = ({
  visible,
  onClose,
  onSuccess,
}: RegistrarClienteModalProps) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const { showToast } = useToast();

  const {
    control,
    handleSubmit,
    reset,
    formState: { isSubmitting },
  } = useForm<ClienteCreateInput>({
    resolver: zodResolver(clienteCreateSchema),
    defaultValues: {
      nombre: "",
      apellido: "",
      cedula: "",
      telefono: "",
      direccion: "",
    },
  });
  const [error, setError] = useState<string | null>(null);

  const onSubmit = handleSubmit(async (data) => {
    setError(null);
    try {
      await apiClient.post(ENDPOINTS.CLIENTES, {
        nombre: data.nombre.trim(),
        apellido: data.apellido?.trim() || null,
        cedula: data.cedula.trim(),
        telefono: data.telefono?.trim() || null,
        direccion: data.direccion?.trim() || null,
      });
      onSuccess?.({
        nombre: data.nombre.trim(),
        apellido: data.apellido?.trim() || "",
        cedula: data.cedula.trim(),
        telefono: data.telefono?.trim() || "",
        direccion: data.direccion?.trim() || "",
      });
      showToast("Cliente registrado con éxito.", "success");
      reset();
      onClose();
    } catch (err: any) {
      const msg = err?.message || "Error al guardar el cliente";
      setError(msg);
      showToast(msg, "error");
    }
  });

  return (
    <Sheet visible={visible} onClose={onClose} title="Nuevo Cliente" scrollable>
      <View style={styles.content}>
        <ErrorMessage message={error} />

        <FormInput
          control={control}
          name="nombre"
          label="Nombre *"
          placeholder="Ej: Maria"
          autoCapitalize="words"
        />
        <FormInput
          control={control}
          name="apellido"
          label="Apellido"
          placeholder="Ej: Lopez"
          autoCapitalize="words"
        />
        <FormInput
          control={control}
          name="cedula"
          label="Cédula / RIF *"
          placeholder="Ej: V-25889001"
          autoCapitalize="characters"
        />
        <FormInput
          control={control}
          name="telefono"
          label="Teléfono"
          placeholder="+58 412 000 0000"
          keyboardType="phone-pad"
        />
        <FormInput
          control={control}
          name="direccion"
          label="Dirección"
          placeholder="Av. Principal..."
          autoCapitalize="sentences"
        />

        <View style={styles.actions}>
          <Button
            title={isSubmitting ? "Guardando..." : "Guardar Cliente"}
            onPress={onSubmit}
            loading={isSubmitting}
            disabled={isSubmitting}
          />
          <Button
            title="Cancelar"
            variant="outline"
            onPress={onClose}
            disabled={isSubmitting}
          />
        </View>
      </View>
    </Sheet>
  );
};

const createStyles = (_colors: ThemeColors, _isDark: boolean) =>
  StyleSheet.create({
    content: { gap: spacing.base, paddingBottom: spacing.md },
    actions: { gap: spacing.base, marginTop: spacing.sm },
  });
