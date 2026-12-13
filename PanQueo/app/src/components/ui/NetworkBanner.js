import { useState, useEffect } from "react";
import { Text, StyleSheet, TouchableOpacity } from "react-native";
import { useNavigation, useIsFocused } from "@react-navigation/native";
import { MaterialIcons } from "@expo/vector-icons";
import NetInfo from "@react-native-community/netinfo";
import { colors, typography, spacing } from "../../lib/theme";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

// Estado compartido de red y health-check para evitar múltiples listeners/timers
// simultáneos cuando hay varias pantallas montadas en el stack.
const listeners = new Set();
let currentState = { isOffline: false, isApiDown: false };
let netInfoUnsubscribe = null;
let healthTimer = null;
let checkingHealth = false;

const notifyAll = () => {
  listeners.forEach((cb) => cb(currentState));
};

const runHealthCheck = async () => {
  if (checkingHealth || currentState.isOffline) return;
  checkingHealth = true;
  try {
    await apiClient.get(ENDPOINTS.HEALTH, { timeout: 4000 });
    if (currentState.isApiDown) {
      currentState = { ...currentState, isApiDown: false };
      notifyAll();
    }
  } catch {
    if (!currentState.isApiDown) {
      currentState = { ...currentState, isApiDown: true };
      notifyAll();
    }
  } finally {
    checkingHealth = false;
  }
};

const startSharedMonitoring = () => {
  if (!netInfoUnsubscribe) {
    netInfoUnsubscribe = NetInfo.addEventListener((state) => {
      const offline = !state.isConnected || state.isInternetReachable === false;
      if (offline !== currentState.isOffline) {
        currentState = { ...currentState, isOffline: offline };
        notifyAll();
      }
      if (!offline) {
        runHealthCheck();
      }
    });
  }
  if (!healthTimer) {
    runHealthCheck();
    healthTimer = setInterval(runHealthCheck, 30000);
  }
};

const stopSharedMonitoringIfIdle = () => {
  if (listeners.size > 0) return;
  if (netInfoUnsubscribe) {
    netInfoUnsubscribe();
    netInfoUnsubscribe = null;
  }
  if (healthTimer) {
    clearInterval(healthTimer);
    healthTimer = null;
  }
};

export const NetworkBanner = () => {
  const isFocused = useIsFocused();
  const [netState, setNetState] = useState(currentState);
  const navigation = useNavigation();

  useEffect(() => {
    if (!isFocused) return undefined;
    const onUpdate = (next) => setNetState(next);
    listeners.add(onUpdate);
    setNetState(currentState);
    startSharedMonitoring();

    return () => {
      listeners.delete(onUpdate);
      stopSharedMonitoringIfIdle();
    };
  }, [isFocused]);

  if (!netState.isOffline && !netState.isApiDown) return null;

  const bannerText = netState.isOffline
    ? "Sin conexión de red. Datos locales en caché."
    : "Servidor API desconectado. Toca para revisar URL.";

  return (
    <TouchableOpacity
      style={[
        styles.banner,
        netState.isOffline ? styles.offlineBg : styles.apiDownBg,
      ]}
      onPress={() => {
        try {
          navigation.navigate("Configuracion");
        } catch {}
      }}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={bannerText}
    >
      <MaterialIcons
        name={netState.isOffline ? "wifi-off" : "cloud-off"}
        size={15}
        color={colors.white}
      />
      <Text style={styles.text}>{bannerText}</Text>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  banner: {
    flexDirection: "row",
    gap: 6,
    minHeight: 36,
    paddingVertical: 8,
    paddingHorizontal: spacing.md,
    alignItems: "center",
    justifyContent: "center",
  },
  offlineBg: {
    backgroundColor: colors.error,
  },
  apiDownBg: {
    backgroundColor: "#B26A00",
  },
  text: {
    ...typography.labelCaption,
    color: colors.white,
    fontSize: 12,
  },
});
