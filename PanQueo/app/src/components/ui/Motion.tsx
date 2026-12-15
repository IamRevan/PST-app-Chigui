import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import type {
  DimensionValue,
  GestureResponderEvent,
  PressableProps,
  StyleProp,
  ViewStyle,
} from 'react-native';
import { useTheme } from '../../lib/theme/ThemeContext';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const EASE_OUT_CUBIC = Easing.out(Easing.cubic);

let cachedReduceMotion = false;
const listeners = new Set<(enabled: boolean) => void>();
let initialized = false;

const initReduceMotion = (): void => {
  if (initialized) return;
  initialized = true;
  AccessibilityInfo.isReduceMotionEnabled()
    .then((enabled) => {
      cachedReduceMotion = Boolean(enabled);
      listeners.forEach((cb) => cb(cachedReduceMotion));
    })
    .catch(() => {});
  AccessibilityInfo.addEventListener?.('reduceMotionChanged', (enabled) => {
    cachedReduceMotion = Boolean(enabled);
    listeners.forEach((cb) => cb(cachedReduceMotion));
  });
};

export const useReduceMotion = (): boolean => {
  const [reduceMotion, setReduceMotion] = useState(cachedReduceMotion);

  useEffect(() => {
    initReduceMotion();
    setReduceMotion(cachedReduceMotion);
    listeners.add(setReduceMotion);
    return () => {
      listeners.delete(setReduceMotion);
    };
  }, []);

  return reduceMotion;
};

export interface PressableScaleProps extends Omit<PressableProps, 'style'> {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  scaleTo?: number;
}

export const PressableScale = ({
  children,
  style,
  scaleTo = 0.97,
  disabled = false,
  onPressIn,
  onPressOut,
  ...rest
}: PressableScaleProps) => {
  const reduceMotion = useReduceMotion();
  const scale = useRef(new Animated.Value(1)).current;
  const opacity = useRef(new Animated.Value(1)).current;

  const handlePressIn = (e: GestureResponderEvent) => {
    if (!disabled) {
      if (reduceMotion) {
        opacity.setValue(0.82);
      } else {
        Animated.timing(scale, {
          toValue: scaleTo,
          duration: 90,
          easing: EASE_OUT_CUBIC,
          useNativeDriver: true,
        }).start();
      }
    }
    onPressIn?.(e);
  };

  const handlePressOut = (e: GestureResponderEvent) => {
    if (reduceMotion) {
      opacity.setValue(1);
    } else {
      Animated.spring(scale, {
        toValue: 1,
        speed: 28,
        bounciness: 0,
        useNativeDriver: true,
      }).start();
    }
    onPressOut?.(e);
  };

  return (
    <AnimatedPressable
      {...rest}
      disabled={disabled}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        style,
        reduceMotion
          ? { opacity }
          : { transform: [{ scale }] },
      ]}
    >
      {children}
    </AnimatedPressable>
  );
};

export interface FadeInViewProps {
  children?: ReactNode;
  delay?: number;
  duration?: number;
  offsetY?: number;
  style?: StyleProp<ViewStyle>;
}

export const FadeInView = ({
  children,
  delay = 0,
  duration = 220,
  offsetY = 8,
  style,
}: FadeInViewProps) => {
  const reduceMotion = useReduceMotion();
  const clampedDelay = Math.min(120, Math.max(0, delay));
  const opacity = useRef(new Animated.Value(reduceMotion ? 1 : 0)).current;
  const translateY = useRef(new Animated.Value(reduceMotion ? 0 : offsetY)).current;

  useEffect(() => {
    if (reduceMotion) {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }

    const anim = Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration,
        delay: clampedDelay,
        easing: EASE_OUT_CUBIC,
        useNativeDriver: true,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration,
        delay: clampedDelay,
        easing: EASE_OUT_CUBIC,
        useNativeDriver: true,
      }),
    ]);
    anim.start();
    return () => anim.stop();
  }, [reduceMotion, duration, clampedDelay, opacity, translateY]);

  return (
    <Animated.View
      style={[
        style,
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
};

export interface SkeletonBoxProps {
  width?: DimensionValue;
  height?: DimensionValue;
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

export const SkeletonBox = ({
  width = '100%',
  height = 16,
  radius = 8,
  style,
}: SkeletonBoxProps) => {
  const { colors, isDark } = useTheme();
  const reduceMotion = useReduceMotion();
  const pulse = useRef(new Animated.Value(0.65)).current;

  useEffect(() => {
    if (reduceMotion) {
      pulse.setValue(0.75);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 750,
          easing: EASE_OUT_CUBIC,
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0.35,
          duration: 750,
          easing: EASE_OUT_CUBIC,
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [reduceMotion, pulse]);

  return (
    <View
      style={[
        styles.skeletonBase,
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: isDark ? colors.surfaceContainer : colors.surfaceContainerLow,
        },
        style,
      ]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          styles.skeletonOverlay,
          {
            borderRadius: radius,
            backgroundColor: isDark ? colors.surfaceContainerHigh : colors.surfaceContainerHigh,
            opacity: pulse,
          },
        ]}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  skeletonBase: {
    overflow: 'hidden',
  },
  skeletonOverlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
  },
});
