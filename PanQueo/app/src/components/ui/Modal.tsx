import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  Animated,
  Easing,
  Modal as RNModal,
  View,
  Text,
  StyleSheet,
  Pressable,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { typography, spacing, borderRadius, shadows } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { useReduceMotion } from './Motion';

const EASE_OUT = Easing.out(Easing.cubic);
const EASE_IN = Easing.in(Easing.cubic);

export interface ModalProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children?: ReactNode;
}

export const SheetModal = ({ visible, onClose, title, children }: ModalProps) => {
  const insets = useSafeAreaInsets();
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const bottomPad = Math.max(spacing.lg, insets.bottom + spacing.md);
  const [mounted, setMounted] = useState(visible);
  const backdrop = useRef(new Animated.Value(0)).current;
  const slideY = useRef(new Animated.Value(36)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        backdrop.setValue(1);
        slideY.setValue(0);
        return;
      }
      backdrop.setValue(0);
      slideY.setValue(36);
      Animated.parallel([
        Animated.timing(backdrop, {
          toValue: 1,
          duration: 220,
          easing: EASE_OUT,
          useNativeDriver: true,
        }),
        Animated.timing(slideY, {
          toValue: 0,
          duration: 240,
          easing: EASE_OUT,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      if (reduceMotion) {
        setMounted(false);
        return;
      }
      Animated.parallel([
        Animated.timing(backdrop, {
          toValue: 0,
          duration: 150,
          easing: EASE_IN,
          useNativeDriver: true,
        }),
        Animated.timing(slideY, {
          toValue: 28,
          duration: 150,
          easing: EASE_IN,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, reduceMotion, backdrop, slideY]);

  if (!mounted) return null;

  return (
    <RNModal visible={mounted} animationType="none" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.avoid}
      >
        <Animated.View
          style={[
            styles.overlay,
            {
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(27, 20, 10, 0.46)',
              opacity: backdrop,
            },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View
            style={[
              styles.sheet,
              {
                backgroundColor: colors.surfaceContainerLowest,
                borderColor: colors.border,
                paddingBottom: bottomPad,
                transform: [{ translateY: slideY }],
              },
            ]}
          >
            <View style={[styles.handle, { backgroundColor: colors.outlineVariant }]} />
            {title && <Text style={[styles.title, { color: colors.onSurface }]}>{title}</Text>}
            {children}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </RNModal>
  );
};

export const CenterModal = ({ visible, onClose, title, children }: ModalProps) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const [mounted, setMounted] = useState(visible);
  const backdrop = useRef(new Animated.Value(0)).current;
  const scale = useRef(new Animated.Value(0.95)).current;

  useEffect(() => {
    if (visible) {
      setMounted(true);
      if (reduceMotion) {
        backdrop.setValue(1);
        scale.setValue(1);
        return;
      }
      backdrop.setValue(0);
      scale.setValue(0.95);
      Animated.parallel([
        Animated.timing(backdrop, {
          toValue: 1,
          duration: 200,
          easing: EASE_OUT,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 1,
          duration: 220,
          easing: EASE_OUT,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (mounted) {
      if (reduceMotion) {
        setMounted(false);
        return;
      }
      Animated.parallel([
        Animated.timing(backdrop, {
          toValue: 0,
          duration: 140,
          easing: EASE_IN,
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.96,
          duration: 140,
          easing: EASE_IN,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) setMounted(false);
      });
    }
  }, [visible, mounted, reduceMotion, backdrop, scale]);

  if (!mounted) return null;

  return (
    <RNModal visible={mounted} animationType="none" transparent onRequestClose={onClose}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={styles.avoid}
      >
        <Animated.View
          style={[
            styles.centerOverlay,
            {
              backgroundColor: isDark ? 'rgba(0, 0, 0, 0.65)' : 'rgba(27, 20, 10, 0.46)',
              opacity: backdrop,
            },
          ]}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          <Animated.View
            style={[
              styles.centerCard,
              {
                backgroundColor: colors.surfaceContainerLowest,
                borderColor: colors.border,
                opacity: backdrop,
                transform: [{ scale }],
              },
            ]}
          >
            {title && <Text style={[styles.centerTitle, { color: colors.onSurface }]}>{title}</Text>}
            {children}
          </Animated.View>
        </Animated.View>
      </KeyboardAvoidingView>
    </RNModal>
  );
};

const styles = StyleSheet.create({
  avoid: { flex: 1 },
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  centerOverlay: {
    flex: 1,
    justifyContent: 'center',
  },
  sheet: {
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    borderTopWidth: 1,
    padding: spacing.gutter,
    maxHeight: '85%',
    ...shadows.lg,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: spacing.md,
  },
  title: {
    ...typography.titleSm,
    marginBottom: spacing.md,
  },
  centerCard: {
    borderRadius: borderRadius.xl,
    borderWidth: 1,
    padding: spacing.lg,
    marginHorizontal: spacing.lg,
    maxHeight: '75%',
    ...shadows.lg,
  },
  centerTitle: {
    ...typography.titleSm,
    marginBottom: spacing.md,
    textAlign: 'center',
  },
});
