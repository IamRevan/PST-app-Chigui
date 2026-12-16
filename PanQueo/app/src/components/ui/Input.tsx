import { useState } from 'react';
import type { ReactNode } from 'react';
import { View, TextInput, Text, StyleSheet, TouchableOpacity } from 'react-native';
import type {
  BlurEvent,
  FocusEvent,
  StyleProp,
  TextInputProps,
  ViewStyle,
} from 'react-native';
import { Eye, EyeOff } from 'lucide-react-native';
import { typography, spacing, borderRadius } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { Icon } from './Icon';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  label?: string;
  error?: string | null;
  icon?: ReactNode | string | number;
  style?: StyleProp<ViewStyle>;
}

export const Input = ({
  label,
  value,
  onChangeText,
  onFocus,
  onBlur,
  placeholder,
  error,
  secureTextEntry,
  keyboardType,
  multiline,
  icon,
  style,
  autoComplete,
  textContentType,
  autoCapitalize = 'none',
  autoCorrect = false,
  maxLength,
  returnKeyType,
  onSubmitEditing,
  editable = true,
}: InputProps) => {
  const { colors, isDark } = useTheme();
  const [showPassword, setShowPassword] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const handleFocus = (e: FocusEvent) => {
    setIsFocused(true);
    onFocus?.(e);
  };

  const handleBlur = (e: BlurEvent) => {
    setIsFocused(false);
    onBlur?.(e);
  };

  return (
    <View style={[styles.container, style]}>
      {label && (
        <Text
          style={[
            styles.label,
            { color: isFocused ? colors.primary : colors.onSurface },
          ]}
        >
          {label}
        </Text>
      )}
      <View
        style={[
          styles.inputRow,
          {
            borderColor: colors.border,
            backgroundColor: colors.surfaceContainerLowest,
          },
          isFocused && {
            borderColor: colors.primary,
            backgroundColor: isDark ? colors.surfaceContainerHigh : '#fcf8ef',
          },
          error ? { borderColor: colors.error } : null,
        ]}
      >
        {icon
          ? typeof icon === 'string' || typeof icon === 'number'
            ? <Text style={[styles.icon, { color: colors.onSurfaceVariant }]}>{icon}</Text>
            : icon
          : null}
        <TextInput
          style={[styles.input, { color: colors.onSurface }, multiline && styles.multiline]}
          value={value}
          onChangeText={onChangeText}
          onFocus={handleFocus}
          onBlur={handleBlur}
          placeholder={placeholder}
          placeholderTextColor={colors.onSurfaceVariant}
          secureTextEntry={Boolean(secureTextEntry && !showPassword)}
          keyboardType={keyboardType}
          multiline={multiline}
          autoCapitalize={autoCapitalize}
          autoCorrect={autoCorrect}
          autoComplete={autoComplete}
          textContentType={textContentType}
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          editable={editable}
        />
        {secureTextEntry && (
          <TouchableOpacity
            onPress={() => setShowPassword((prev) => !prev)}
            style={styles.eyeButton}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
          >
            <Icon
              icon={showPassword ? EyeOff : Eye}
              size={20}
              color={isFocused ? colors.primary : colors.onSurfaceVariant}
            />
          </TouchableOpacity>
        )}
      </View>
      {error && <Text style={[styles.error, { color: colors.error }]}>{error}</Text>}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.labelBold,
    marginBottom: spacing.xs,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: borderRadius.lg,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    minHeight: 46,
    gap: spacing.sm,
  },
  icon: {
    fontSize: 18,
  },
  eyeButton: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    ...typography.bodyMd,
    flex: 1,
    paddingVertical: 0,
  },
  multiline: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  error: {
    ...typography.bodySm,
    marginTop: spacing.xs,
  },
});
