import type { ReactNode } from "react";
import { StyleSheet, Platform } from "react-native";
import type { StyleProp, ViewStyle } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import type { Edge } from "react-native-safe-area-context";
import { useTheme } from "../../lib/theme/ThemeContext";
import { NetworkBanner } from "../ui/NetworkBanner";

export interface ScreenWrapperProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  edges?: Edge[];
}

/**
 * ScreenWrapper homologado para Android e iOS:
 * - Utiliza react-native-safe-area-context eliminando el warning de SafeAreaView deprecado.
 * - Protege los botones superiores (atrás, acciones) del choque con el notch y barra de notificaciones en Android.
 * - Admite personalización de edges según el contexto de la pantalla.
 */
export const ScreenWrapper = ({ children, style, edges = ["top"] }: ScreenWrapperProps) => {
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();
  const hasTopEdge = Array.isArray(edges) && edges.includes("top");

  return (
    <SafeAreaView
      style={[
        styles.container,
        { backgroundColor: colors.surface },
        // En Android, si insets.top es muy pequeño o 0, aseguramos holgura mínima cuando la pantalla gestiona el borde superior
        hasTopEdge && Platform.OS === "android" && insets.top <= 20 && { paddingTop: 8 },
        style,
      ]}
      edges={edges}
    >
      <NetworkBanner />
      {children}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
