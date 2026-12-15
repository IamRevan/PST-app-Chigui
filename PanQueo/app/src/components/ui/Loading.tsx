import { View, ActivityIndicator, Text, StyleSheet } from 'react-native';
import { typography } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';

export interface LoadingProps {
  message?: string;
}

export const Loading = ({ message = 'Cargando...' }: LoadingProps) => {
  const { colors } = useTheme();

  return (
    <View style={styles.container}>
      <ActivityIndicator size="large" color={colors.primary} />
      <Text style={[styles.text, { color: colors.onSurfaceVariant }]}>{message}</Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    ...typography.bodyMd,
    marginTop: 12,
  },
});
