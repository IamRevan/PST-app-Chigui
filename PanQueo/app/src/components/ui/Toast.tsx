import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react-native';
import { borderRadius, fonts, shadows, spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { Icon } from './Icon';

export type ToastType = 'success' | 'error' | 'info';

interface ToastItem {
  id: number;
  message: string;
  type: ToastType;
}

export interface ToastContextValue {
  showToast: (message: string, type?: ToastType) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const TOAST_DURATION_MS = 3400;
let nextToastId = 1;

interface ToastBannerProps {
  toast: ToastItem;
  onDismiss: (id: number) => void;
}

const ToastBanner = ({ toast, onDismiss }: ToastBannerProps) => {
  const { colors } = useTheme();
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : 12);

  useEffect(() => {
    opacity.set(withTiming(1, { duration: 180, easing: EASE_OUT }));
    if (!reducedMotion) {
      translateY.set(withTiming(0, { duration: 220, easing: EASE_OUT }));
    }
  }, [opacity, translateY, reducedMotion]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.get(),
    transform: [{ translateY: translateY.get() }],
  }));

  const palette = useMemo(() => {
    if (toast.type === 'success') {
      return {
        bg: '#052e16',
        border: '#10b9814d',
        text: '#ecfdf5',
        icon: CheckCircle2,
      };
    }
    if (toast.type === 'error') {
      return {
        bg: '#450a0a',
        border: '#ef444466',
        text: '#fef2f2',
        icon: AlertCircle,
      };
    }
    return {
      bg: '#261a00',
      border: colors.borderStrong,
      text: '#fcf9f8',
      icon: Info,
    };
  }, [toast.type, colors.borderStrong]);

  return (
    <Animated.View
      accessibilityRole="alert"
      accessibilityLiveRegion="polite"
      style={[
        styles.toast,
        shadows.md,
        {
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
        animStyle,
      ]}
    >
      <Icon icon={palette.icon} size={18} color="#ffc107" />
      <Text style={[styles.message, { color: palette.text }]} numberOfLines={3}>
        {toast.message}
      </Text>
      <Pressable
        onPress={() => onDismiss(toast.id)}
        hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
        accessibilityRole="button"
        accessibilityLabel="Cerrar notificación"
        style={styles.closeBtn}
      >
        <Icon icon={X} size={15} color={palette.text} />
      </Pressable>
    </Animated.View>
  );
};

export const ToastProvider = ({ children }: { children: ReactNode }) => {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const insets = useSafeAreaInsets();
  const timersRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  const dismiss = useCallback((id: number) => {
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (message: string, type: ToastType = 'info') => {
      const id = nextToastId++;
      setToasts((prev) => [...prev.slice(-2), { id, message, type }]);
      const timer = setTimeout(() => {
        timersRef.current.delete(id);
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, TOAST_DURATION_MS);
      timersRef.current.set(id, timer);
    },
    [],
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((timer) => clearTimeout(timer));
      timers.clear();
    };
  }, []);

  const value = useMemo<ToastContextValue>(() => ({ showToast }), [showToast]);
  const bottomOffset = Math.max(insets.bottom + 76, 84);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {toasts.length > 0 && (
        <View
          pointerEvents="box-none"
          style={[styles.viewport, { bottom: bottomOffset }]}
        >
          {toasts.map((toast) => (
            <ToastBanner key={toast.id} toast={toast} onDismiss={dismiss} />
          ))}
        </View>
      )}
    </ToastContext.Provider>
  );
};

export const useToast = (): ToastContextValue => {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error('useToast debe usarse dentro de ToastProvider');
  }
  return ctx;
};

const styles = StyleSheet.create({
  viewport: {
    position: 'absolute',
    left: spacing.md,
    right: spacing.md,
    zIndex: 90,
    gap: spacing.sm,
    alignItems: 'center',
  },
  toast: {
    width: '100%',
    maxWidth: 420,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  message: {
    flex: 1,
    fontFamily: fonts.interMedium,
    fontSize: 13.5,
    lineHeight: 18,
  },
  closeBtn: {
    padding: 4,
    opacity: 0.8,
  },
});
