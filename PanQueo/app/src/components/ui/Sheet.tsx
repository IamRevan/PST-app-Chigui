import { useCallback, useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { DimensionValue } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { X } from 'lucide-react-native';
import { borderRadius, fonts, shadows, spacing, typography } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { Icon } from './Icon';

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const DISMISS_DISTANCE = 110;
const DISMISS_VELOCITY = 700;

export interface SheetProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  maxHeight?: DimensionValue;
  scrollable?: boolean;
  footer?: ReactNode;
  children?: ReactNode;
}

/**
 * Primitiva Bottom Sheet con Reanimated + Gesture Handler.
 * Soporta arrastre para cerrar, teclado, reduce-motion y tema claro/oscuro.
 */
export const Sheet = ({
  visible,
  onClose,
  title,
  subtitle,
  maxHeight = '90%',
  scrollable = false,
  footer,
  children,
}: SheetProps) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const reducedMotion = useReducedMotion();
  const [mounted, setMounted] = useState(visible);

  const backdrop = useSharedValue(0);
  const translateY = useSharedValue(reducedMotion ? 0 : 420);

  const finishClose = useCallback(() => {
    setMounted(false);
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reducedMotion) {
        backdrop.set(1);
        translateY.set(0);
        return;
      }
      backdrop.set(0);
      translateY.set(360);
      backdrop.set(withTiming(1, { duration: 220, easing: EASE_SHEET }));
      translateY.set(withSpring(0, { duration: 300, dampingRatio: 0.85 }));
    } else if (mounted) {
      if (reducedMotion) {
        setMounted(false);
        return;
      }
      backdrop.set(withTiming(0, { duration: 160, easing: EASE_SHEET }));
      translateY.set(
        withTiming(360, { duration: 180, easing: EASE_SHEET }, (finished) => {
          if (finished) {
            scheduleOnRN(finishClose);
          }
        }),
      );
    }
  }, [visible, mounted, reducedMotion, backdrop, translateY, finishClose]);

  const panGesture = Gesture.Pan()
    .onUpdate((e) => {
      if (e.translationY >= 0) {
        translateY.set(e.translationY);
      } else {
        // Resistencia elástica al arrastrar hacia arriba
        translateY.set(e.translationY * 0.2);
      }
    })
    .onEnd((e) => {
      if (e.translationY > DISMISS_DISTANCE || e.velocityY > DISMISS_VELOCITY) {
        backdrop.set(withTiming(0, { duration: 160, easing: EASE_SHEET }));
        translateY.set(
          withTiming(400, { duration: 180, easing: EASE_SHEET }, (finished) => {
            if (finished) {
              scheduleOnRN(onClose);
            }
          }),
        );
      } else {
        translateY.set(
          withSpring(0, { duration: 300, dampingRatio: 0.8, velocity: e.velocityY }),
        );
      }
    });

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdrop.get(),
  }));

  const sheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  if (!mounted) return null;

  const bottomPad = Math.max(spacing.lg, insets.bottom + spacing.md);

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.avoid}
      >
        <Animated.View
          style={[
            styles.overlay,
            {
              backgroundColor: isDark
                ? 'rgba(0, 0, 0, 0.65)'
                : 'rgba(27, 20, 10, 0.46)',
            },
            backdropStyle,
          ]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityLabel="Cerrar panel"
          />

          <Animated.View
            style={[
              styles.sheet,
              shadows.lg,
              {
                maxHeight,
                backgroundColor: colors.surfaceContainerLowest,
                borderColor: colors.border,
                paddingBottom: bottomPad,
              },
              sheetStyle,
            ]}
          >
            <GestureDetector gesture={panGesture}>
              <View style={styles.dragArea}>
                <View
                  style={[styles.handle, { backgroundColor: colors.outlineVariant }]}
                />
                {(title || subtitle) && (
                  <View style={styles.headerRow}>
                    <View style={styles.headerText}>
                      {title && (
                        <Text style={[styles.title, { color: colors.onSurface }]}>
                          {title}
                        </Text>
                      )}
                      {subtitle && (
                        <Text
                          style={[styles.subtitle, { color: colors.onSurfaceVariant }]}
                        >
                          {subtitle}
                        </Text>
                      )}
                    </View>
                    <Pressable
                      onPress={onClose}
                      accessibilityRole="button"
                      accessibilityLabel="Cerrar"
                      style={({ pressed }) => [
                        styles.closeBtn,
                        {
                          backgroundColor: pressed
                            ? colors.surfaceContainerHigh
                            : colors.surfaceContainerLow,
                        },
                      ]}
                    >
                      <Icon icon={X} size={18} color={colors.onSurfaceVariant} />
                    </Pressable>
                  </View>
                )}
              </View>
            </GestureDetector>

            {scrollable ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.scrollContent}
              >
                {children}
              </ScrollView>
            ) : (
              children
            )}

            {footer && <View style={styles.footer}>{footer}</View>}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  avoid: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: borderRadius['2xl'],
    borderTopRightRadius: borderRadius['2xl'],
    borderTopWidth: 1,
    borderLeftWidth: 1,
    borderRightWidth: 1,
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
  },
  dragArea: {
    paddingBottom: spacing.xs,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginTop: 4,
    marginBottom: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.sm,
    marginBottom: spacing.sm,
  },
  headerText: {
    flex: 1,
  },
  title: {
    ...typography.titleSm,
  },
  subtitle: {
    fontFamily: fonts.interRegular,
    fontSize: 13,
    lineHeight: 18,
    marginTop: 2,
  },
  closeBtn: {
    width: 44,
    height: 44,
    borderRadius: borderRadius.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    paddingBottom: spacing.sm,
  },
  footer: {
    paddingTop: spacing.sm,
  },
});
