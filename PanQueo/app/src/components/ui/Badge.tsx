import { View, Text, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { fonts, typography, spacing } from '../../lib/theme';
import type { ThemeColors } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

export type BadgeVariant =
  | 'success'
  | 'warning'
  | 'critical'
  | 'info'
  | 'default'
  | 'pendiente'
  | 'enCocina'
  | 'listo'
  | 'entregado';

export interface BadgeProps {
  label: string;
  variant?: BadgeVariant | string;
  dot?: boolean;
  style?: StyleProp<ViewStyle>;
}

const getBadgePalettes = (
  colors: ThemeColors,
): Record<string, { bg: string; text: string }> => ({
  success: { bg: colors.successBg, text: colors.listo },
  warning: { bg: colors.warnBg, text: colors.metricText1 },
  critical: { bg: colors.errorContainer, text: colors.onErrorContainer },
  info: { bg: colors.infoBg, text: colors.metricText3 },
  default: { bg: colors.surfaceContainer, text: colors.onSurfaceVariant },
  // Order-specific badges
  pendiente: { bg: colors.pendienteBg, text: colors.pendiente },
  enCocina: { bg: colors.enCocinaBg, text: colors.enCocina },
  listo: { bg: colors.listoBg, text: colors.listo },
  entregado: { bg: colors.entregadoBg, text: colors.entregado },
});

export const Badge = ({ label, variant = 'default', dot, style }: BadgeProps) => {
  const { colors } = useTheme();
  const palettes = getBadgePalettes(colors);
  const palette = palettes[variant] || palettes.default;

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: palette.bg,
          borderColor: `${palette.text}24`,
        },
        style,
      ]}
    >
      {dot && <View style={[styles.dot, { backgroundColor: palette.text }]} />}
      <Text style={[styles.text, { color: palette.text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    borderRadius: 999,
    borderWidth: 1,
    alignSelf: 'flex-start',
    gap: spacing.xs,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  text: {
    ...typography.metadata,
    fontFamily: fonts.interBold,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
});
