import { useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { Button, Input } from "../../components/ui";
import { SheetModal } from "../../components/ui/Modal";
import { colors, typography, spacing } from "../../lib/theme";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

export const RegistrarClienteModal = ({ visible, onClose, onSuccess }) => {
  const [form, setForm] = useState({
    nombre: "",
    apellido: "",
    cedula: "",
    telefono: "",
    direccion: "",
  });
  const [error, setError] = useState(null);

  const handleChange = (field, value) => {
    setForm((prev) => ({ ...prev, [field]: value }));
    setError(null);
  };

  const [saving, setSaving] = useState(false);

  const handleSubmit = async () => {
    if (!form.nombre || !form.apellido || !form.cedula || !form.telefono) {
      setError("Completa todos los campos requeridos");
      return;
    }

    setSaving(true);
    setError(null);
    try {
      await apiClient.post(ENDPOINTS.CLIENTES, form);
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
    <SheetModal visible={visible} onClose={onClose} title="Registrar Cliente">
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {error && <Text style={styles.errorText}>{error}</Text>}

        <Input
          label="Nombre"
          value={form.nombre}
          onChangeText={(v) => handleChange("nombre", v)}
          placeholder="Ej: Maria"
        />
        <Input
          label="Apellido"
          value={form.apellido}
          onChangeText={(v) => handleChange("apellido", v)}
          placeholder="Ej: Lopez"
        />
        <Input
          label="Cédula"
          value={form.cedula}
          onChangeText={(v) => handleChange("cedula", v)}
          placeholder="Ej: 25.889.001"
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
        />

        <View style={styles.actions}>
          <Button
            title={saving ? "Guardando..." : "Guardar Cliente"}
            onPress={handleSubmit}
            disabled={saving}
            style={styles.saveBtn}
          />
          <Button
            title="Cancelar"
            variant="outline"
            onPress={onClose}
            disabled={saving}
            style={styles.cancelBtn}
          />
        </View>
      </ScrollView>
    </SheetModal>
  );
};

const styles = StyleSheet.create({
  content: { gap: spacing.sm },
  errorText: {
    ...typography.bodySm,
    color: colors.error,
    marginBottom: spacing.xs,
  },
  actions: { gap: spacing.sm, marginTop: spacing.md },
  saveBtn: {},
  cancelBtn: { borderWidth: 1, borderColor: colors.outline },
});
