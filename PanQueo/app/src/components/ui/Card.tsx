import type { ReactNode } from 'react';
import { View, StyleSheet } from 'react-native';
import type { StyleProp, ViewStyle } from 'react-native';
import { borderRadius, spacing } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

export interface CardProps {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  variant?: 'elevated' | 'border';
}

export const Card = ({ children, style, variant = 'elevated' }: CardProps) => {
  const { colors, isDark } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainerLowest,
          borderColor: colors.border,
        },
        variant === 'elevated' && {
          shadowColor: isDark ? '#000000' : '#261a00',
          shadowOffset: { width: 0, height: 2 },
          shadowOpacity: isDark ? 0.28 : 0.06,
          shadowRadius: 6,
          elevation: 2,
        },
        variant === 'border' && styles.borderOnly,
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderRadius: borderRadius.xl,
    padding: spacing.md,
    borderWidth: 1,
  },
  borderOnly: {
    shadowOpacity: 0,
    elevation: 0,
  },
});
