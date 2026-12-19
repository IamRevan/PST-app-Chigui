import { useState, useEffect, useMemo } from "react";
import { View, Text, StyleSheet, TouchableOpacity } from "react-native";
import { useNavigation, useIsFocused } from "@react-navigation/native";
import { WifiOff, CloudOff, RefreshCw, CloudUpload } from "lucide-react-native";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoSubscription } from "@react-native-community/netinfo";
import { typography, spacing, borderRadius, fonts, tabularNums } from "../../lib/theme";
import type { ThemeColors } from "../../lib/theme";
import { useTheme } from "../../lib/theme/ThemeContext";
import { Icon } from "./Icon";
import apiClient from "../../lib/api/client";
import { ENDPOINTS } from "../../lib/api/endpoints";
import {
  useOfflineQueue,
  flushOfflineQueue,
  offlineQueue,
} from "../../lib/offlineQueue";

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
    const recovered = currentState.isApiDown;
    if (recovered) {
      currentState = { ...currentState, isApiDown: false };
      notifyAll();
    }
    if (recovered && offlineQueue.getSnapshot().pendingCount > 0) {
      void flushOfflineQueue();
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
        void runHealthCheck();
      }
    });
  }
  if (!healthTimer) {
    void runHealthCheck();
    healthTimer = setInterval(() => {
      void runHealthCheck();
    }, 30000);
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
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { pendingCount, isSyncing, flush } = useOfflineQueue();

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

  const shouldShow =
    netState.isOffline || netState.isApiDown || isSyncing || pendingCount > 0;
  if (!shouldShow) return null;

  const pendingSuffix =
    pendingCount > 0
      ? ` · ${pendingCount} ${pendingCount === 1 ? "pendiente" : "pendientes"}`
      : "";

  let bannerText = "";
  let bgColor = colors.error;
  let fgColor = colors.onError;
  let iconComp = WifiOff;
  let showRetry = false;

  if (isSyncing) {
    bannerText =
      pendingCount > 0
        ? `Sincronizando ${pendingCount} ${pendingCount === 1 ? "pendiente" : "pendientes"}...`
        : "Sincronizando...";
    bgColor = colors.primaryContainer;
    fgColor = colors.onPrimaryContainer;
    iconComp = RefreshCw;
  } else if (netState.isOffline) {
    bannerText =
      pendingCount > 0
        ? `Sin conexión${pendingSuffix}`
        : "Sin conexión de red. Datos locales en caché.";
    bgColor = colors.error;
    fgColor = colors.onError;
    iconComp = WifiOff;
  } else if (netState.isApiDown) {
    bannerText =
      pendingCount > 0
        ? `Servidor desconectado${pendingSuffix}`
        : "Servidor API desconectado. Toca para revisar URL.";
    bgColor = "#8c5300";
    fgColor = "#ffffff";
    iconComp = CloudOff;
    showRetry = pendingCount > 0;
  } else {
    bannerText = `${pendingCount} ${pendingCount === 1 ? "acción pendiente" : "acciones pendientes"} por sincronizar`;
    bgColor = colors.primaryContainer;
    fgColor = colors.onPrimaryContainer;
    iconComp = CloudUpload;
    showRetry = true;
  }

  return (
    <View style={[styles.banner, { backgroundColor: bgColor }]}>
      <TouchableOpacity
        style={styles.infoPressable}
        onPress={() => {
          if (netState.isOffline || netState.isApiDown) {
            try {
              navigation.navigate("Configuracion");
            } catch {}
          } else if (!isSyncing && pendingCount > 0) {
            void flush();
          }
        }}
        activeOpacity={0.8}
        accessibilityRole="button"
        accessibilityLabel={bannerText}
      >
        <Icon icon={iconComp} size={15} color={fgColor} />
        <Text style={[styles.text, { color: fgColor }]} numberOfLines={1}>
          {bannerText}
        </Text>
      </TouchableOpacity>

      {showRetry && (
        <TouchableOpacity
          style={[
            styles.retryBtn,
            {
              borderColor: fgColor,
              backgroundColor:
                bgColor === colors.primaryContainer ? "#261a0014" : "#ffffff24",
            },
          ]}
          onPress={() => {
            void flush();
          }}
          activeOpacity={0.75}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          accessibilityRole="button"
          accessibilityLabel="Reintentar sincronización"
        >
          <Icon icon={RefreshCw} size={12} color={fgColor} />
          <Text style={[styles.retryText, { color: fgColor }]}>Reintentar</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const createStyles = (_colors: ThemeColors) =>
  StyleSheet.create({
    banner: {
      flexDirection: "row",
      gap: spacing.sm,
      minHeight: 38,
      paddingVertical: 6,
      paddingHorizontal: spacing.md,
      alignItems: "center",
      justifyContent: "space-between",
    },
    infoPressable: {
      flex: 1,
      flexDirection: "row",
      gap: 6,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 26,
    },
    text: {
      ...typography.labelCaption,
      ...tabularNums,
      fontFamily: fonts.interSemiBold,
      fontSize: 12,
      flexShrink: 1,
    },
    retryBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: borderRadius.full,
      borderWidth: 1,
      minHeight: 28,
    },
    retryText: {
      ...typography.labelCaption,
      fontFamily: fonts.interBold,
      fontSize: 11,
    },
  });
