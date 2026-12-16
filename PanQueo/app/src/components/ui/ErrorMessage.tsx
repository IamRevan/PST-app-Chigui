import { View, Text, StyleSheet } from 'react-native';
import { AlertCircle } from 'lucide-react-native';
import { typography, spacing, borderRadius } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { Icon } from './Icon';

export interface ErrorMessageProps {
  message?: string | null;
}

export const ErrorMessage = ({ message }: ErrorMessageProps) => {
  const { colors } = useTheme();
  if (!message) return null;

  return (
    <View
      style={[
        styles.container,
        {
          backgroundColor: colors.errorContainer,
          borderColor: `${colors.error}44`,
        },
      ]}
    >
      <Icon icon={AlertCircle} size={18} color={colors.onErrorContainer} />
      <Text style={[styles.text, { color: colors.onErrorContainer }]}>{message}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: borderRadius.lg,
    borderWidth: 1,
    marginBottom: spacing.md,
  },
  text: {
    ...typography.bodySm,
    flex: 1,
  },
});
