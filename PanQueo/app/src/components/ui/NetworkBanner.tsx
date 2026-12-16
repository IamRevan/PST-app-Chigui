import { useState, useEffect } from "react";
import { Text, StyleSheet, TouchableOpacity } from "react-native";
import { useNavigation, useIsFocused } from "@react-navigation/native";
import { WifiOff, CloudOff } from "lucide-react-native";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoSubscription } from "@react-native-community/netinfo";
import { typography, spacing } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { Icon } from "./Icon";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";

interface NetState {
  isOffline: boolean;
  isApiDown: boolean;
}

// Estado compartido de red y health-check para evitar múltiples listeners/timers
// simultáneos cuando hay varias pantallas montadas en el stack.
const listeners = new Set<(state: NetState) => void>();
let currentState: NetState = { isOffline: false, isApiDown: false };
let netInfoUnsubscribe: NetInfoSubscription | null = null;
let healthTimer: ReturnType<typeof setInterval> | null = null;
let checkingHealth = false;

const notifyAll = (): void => {
  listeners.forEach((cb) => cb(currentState));
};

const runHealthCheck = async (): Promise<void> => {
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

const startSharedMonitoring = (): void => {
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

const stopSharedMonitoringIfIdle = (): void => {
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
  const [netState, setNetState] = useState<NetState>(currentState);
  const navigation = useNavigation<any>();
  const { colors } = useTheme();

  useEffect(() => {
    if (!isFocused) return undefined;
    const onUpdate = (next: NetState) => setNetState(next);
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

  const bgColor = netState.isOffline ? colors.error : "#8c5300";
  const fgColor = netState.isOffline ? colors.onError : "#ffffff";

  return (
    <TouchableOpacity
      style={[styles.banner, { backgroundColor: bgColor }]}
      onPress={() => {
        try {
          navigation.navigate("Configuracion");
        } catch {}
      }}
      activeOpacity={0.8}
      accessibilityRole="button"
      accessibilityLabel={bannerText}
    >
      <Icon
        icon={netState.isOffline ? WifiOff : CloudOff}
        size={15}
        color={fgColor}
      />
      <Text style={[styles.text, { color: fgColor }]}>{bannerText}</Text>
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
  text: {
    ...typography.labelCaption,
    fontSize: 12,
  },
});
