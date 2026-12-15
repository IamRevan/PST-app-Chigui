import { Text, StyleSheet } from 'react-native';
import { typography, borderRadius, spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { PressableScale } from './Motion';

export const Button = ({
  title,
  onPress,
  variant = 'primary',
  disabled = false,
  loading = false,
  style,
  icon,
}) => {
  const { colors } = useTheme();
  const isSecondary = variant === 'secondary';
  const isOutline = variant === 'outline';
  const bg = isSecondary
    ? colors.primary
    : isOutline
      ? 'transparent'
      : colors.primaryContainer;
  const txt = isSecondary
    ? colors.onPrimary
    : isOutline
      ? colors.primary
      : colors.onPrimaryContainer;
  const border = isOutline ? colors.outline : 'transparent';

  return (
    <PressableScale
      style={[
        styles.base,
        { backgroundColor: bg, borderColor: border },
        disabled && styles.disabled,
        style,
      ]}
      onPress={onPress}
      disabled={disabled || loading}
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: Boolean(disabled || loading), busy: Boolean(loading) }}
    >
      {icon && <Text style={styles.icon}>{icon}</Text>}
      <Text style={[styles.text, { color: disabled ? colors.onSurfaceVariant : txt }]}>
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
    fontSize: 20,
  },
  disabled: {
    opacity: 0.5,
  },
});
