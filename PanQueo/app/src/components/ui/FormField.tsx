import type { ReactElement } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Controller } from 'react-hook-form';
import type { Control, ControllerRenderProps, FieldPath, FieldValues } from 'react-hook-form';
import { spacing, typography } from '../../lib/theme';
import { useTheme } from '../../lib/theme/ThemeContext';
import { Input } from './Input';
import type { InputProps } from './Input';

export interface FormFieldRenderParams<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues>,
> {
  field: ControllerRenderProps<TFieldValues, TName>;
  error?: string;
}

export interface FormFieldProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> {
  control: Control<TFieldValues>;
  name: TName;
  label?: string;
  render: (params: FormFieldRenderParams<TFieldValues, TName>) => ReactElement;
}

/**
 * Campo controlado genérico para React Hook Form con label y error accesible.
 */
export function FormField<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({ control, name, label, render }: FormFieldProps<TFieldValues, TName>) {
  const { colors } = useTheme();

  return (
    <Controller
      control={control}
      name={name}
      render={({ field, fieldState }) => {
        const error = fieldState.error?.message;
        return (
          <View style={styles.fieldWrap}>
            {label && (
              <Text style={[styles.label, { color: colors.onSurface }]}>{label}</Text>
            )}
            {render({ field, error })}
            {error && (
              <Text
                accessibilityRole="alert"
                style={[styles.error, { color: colors.error }]}
              >
                {error}
              </Text>
            )}
          </View>
        );
      }}
    />
  );
}

export interface FormInputProps<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
> extends Omit<InputProps, 'value' | 'onChangeText' | 'onBlur' | 'error'> {
  control: Control<TFieldValues>;
  name: TName;
  transformValue?: (value: unknown) => string;
  transformChange?: (text: string) => unknown;
}

/**
 * Input controlado integrado con React Hook Form y estilos PanQueo (>=44px).
 */
export function FormInput<
  TFieldValues extends FieldValues,
  TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>,
>({
  control,
  name,
  transformValue,
  transformChange,
  ...inputProps
}: FormInputProps<TFieldValues, TName>) {
  return (
    <Controller
      control={control}
      name={name}
      render={({ field: { value, onChange, onBlur }, fieldState }) => {
        const stringValue = transformValue
          ? transformValue(value)
          : value == null
            ? ''
            : String(value);

        return (
          <Input
            {...inputProps}
            value={stringValue}
            onChangeText={(text) =>
              onChange(transformChange ? transformChange(text) : text)
            }
            onBlur={onBlur}
            error={fieldState.error?.message}
          />
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  fieldWrap: {
    marginBottom: spacing.md,
  },
  label: {
    ...typography.labelBold,
    marginBottom: spacing.xs,
  },
  error: {
    ...typography.bodySm,
    marginTop: spacing.xs,
  },
});
