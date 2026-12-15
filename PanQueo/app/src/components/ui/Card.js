import { View, StyleSheet } from 'react-native';
import { borderRadius, spacing, shadows } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

export const Card = ({ children, style, variant = 'elevated' }) => {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: colors.surfaceContainerLowest,
          borderColor: colors.borderWarm,
        },
        variant === 'elevated' && shadows.sm,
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
    borderRadius: borderRadius.lg,
    padding: spacing.md,
    borderWidth: 1,
  },
  borderOnly: {
    shadowOpacity: 0,
    elevation: 0,
  },
});
