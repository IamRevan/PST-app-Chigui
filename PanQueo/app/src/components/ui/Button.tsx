import type { ReactNode } from 'react';
import { Text, StyleSheet } from 'react-native';
import type { GestureResponderEvent, StyleProp, ViewStyle } from 'react-native';
import { typography, borderRadius, spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { PressableScale } from './Motion';

export type ButtonVariant = 'primary' | 'secondary' | 'outline' | 'danger';

export interface ButtonProps {
  title: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  icon?: ReactNode | string | number;
}

export const Button = ({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  icon,
}: ButtonProps) => {
  const { colors } = useTheme();
  const isSecondary = variant === 'secondary';
  const isOutline = variant === 'outline';
  const isDanger = variant === 'danger';
  const bg = isSecondary
    ? colors.primary
    : isDanger
      ? colors.errorContainer
      : isOutline
        ? 'transparent'
        : colors.primaryContainer;
  const txt = isSecondary
    ? colors.onPrimary
    : isDanger
      ? colors.onErrorContainer
      : isOutline
        ? colors.accentText
        : colors.onPrimaryContainer;
  const border = isOutline
    ? colors.borderStrong
    : isDanger
      ? `${colors.error}55`
      : 'transparent';

  return (
    <PressableScale
      style={[
        styles.base,
        { backgroundColor: bg, borderColor: border },
        (disabled || loading) && styles.disabled,
        style,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
    >
      {icon
        ? typeof icon === 'string' || typeof icon === 'number'
          ? <Text style={[styles.icon, { color: txt }]}>{icon}</Text>
          : icon
        : null}
      <Text style={[styles.text, { color: txt }]}>
        {loading ? 'Cargando...' : title}
      </Text>
    </PressableScale>
  );
};

const styles = StyleSheet.create({
  base: {
    minHeight: 48,
    paddingVertical: 12,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    gap: spacing.base,
  },
  text: {
    ...typography.buttonText,
  },
  icon: {
    fontSize: 18,
  },
  disabled: {
    opacity: 0.52,
  },
});
