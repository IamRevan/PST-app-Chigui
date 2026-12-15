import { useState, useMemo } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { Button, Input, ErrorMessage } from "../../components/ui";
import { SheetModal } from "../../components/ui/Modal";
import { spacing } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

export const RegistrarClienteModal = ({ visible, onClose, onSuccess }) => {
  const { colors, isDark } = useTheme();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);

  const [form, setForm] = useState({
    nombre: "",
    apellido: "",
    cedula: "",
    telefono: "",
    direccion: "",
  });
  const [error, setError] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const handleSubmit = async () => {
    if (!form.nombre.trim() || !form.apellido.trim() || !form.cedula.trim()) {
      setError("Nombre, apellido y cédula son obligatorios.");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiClient.post(ENDPOINTS.CLIENTES, {
        nombre: form.nombre.trim(),
        apellido: form.apellido.trim(),
        cedula: form.cedula.trim(),
        telefono: form.telefono.trim() || null,
        direccion: form.direccion.trim() || null,
      });
      onSuccess?.(form);
      setForm({
        nombre: "",
        apellido: "",
        cedula: "",
        telefono: "",
        direccion: "",
      });
      onClose();
    } catch (err) {
      setError(err.message || "Error al guardar el cliente");
    } finally {
      setSaving(false);
    }
  };

  return (
    <SheetModal visible={visible} onClose={onClose} title="Nuevo Cliente">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <ErrorMessage message={error} />

        <Input
          label="Nombre *"
          value={form.nombre}
          onChangeText={(v) => handleChange("nombre", v)}
          placeholder="Ej: Maria"
          autoCapitalize="words"
        />
        <Input
          label="Apellido *"
          value={form.apellido}
          onChangeText={(v) => handleChange("apellido", v)}
          placeholder="Ej: Lopez"
          autoCapitalize="words"
        />
        <Input
          label="Cédula / RIF *"
          value={form.cedula}
          onChangeText={(v) => handleChange("cedula", v)}
          placeholder="Ej: V-25889001"
          autoCapitalize="characters"
        />
        <Input
          label="Teléfono"
          value={form.telefono}
          onChangeText={(v) => handleChange("telefono", v)}
          placeholder="+58 412 000 0000"
          keyboardType="phone-pad"
        />
        <Input
          label="Dirección"
          value={form.direccion}
          onChangeText={(v) => handleChange("direccion", v)}
          placeholder="Av. Principal..."
          autoCapitalize="sentences"
        />

        <View style={styles.actions}>
          <Button
            title={saving ? "Guardando..." : "Guardar Cliente"}
            onPress={handleSubmit}
            disabled={saving}
          />
          <Button
            title="Cancelar"
            variant="outline"
            onPress={onClose}
            disabled={saving}
          />
        </View>
      </ScrollView>
    </SheetModal>
  );
};

const createStyles = () =>
  StyleSheet.create({
    content: { gap: spacing.base, paddingBottom: spacing.md },
    actions: { gap: spacing.base, marginTop: spacing.sm },
  });
