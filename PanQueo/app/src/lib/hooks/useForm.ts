import { useState, useCallback } from 'react';
import { validate } from '../utils/validators';
import type { ValidationRule } from '../utils/validators';

export const useForm = <T extends Record<string, any>>(
  initialValues: T,
  validationRules: Partial<Record<keyof T, ValidationRule[]>> = {},
) => {
  const [values, setValues] = useState<T>(initialValues);
  const [errors, setErrors] = useState<Partial<Record<keyof T, string | null>>>({});
  const [touched, setTouched] = useState<Partial<Record<keyof T, boolean>>>({});

  const handleChange = useCallback((field: keyof T, value: any) => {
    setValues((prev) => ({ ...prev, [field]: value }));
    setTouched((prev) => ({ ...prev, [field]: true }));
    setErrors((prev) => ({ ...prev, [field]: null }));
  }, []);

  const handleBlur = useCallback(
    (field: keyof T) => {
      setTouched((prev) => ({ ...prev, [field]: true }));
      const fieldRules = validationRules[field];
      if (fieldRules) {
        const fieldErrors = validate(
          { [field]: values[field] },
          { [field]: fieldRules },
        );
        setErrors((prev) => ({
          ...prev,
          [field]: fieldErrors[field as string] || null,
        }));
      }
    },
    [values, validationRules],
  );

  const validateAll = useCallback(() => {
    const allErrors = validate(values, validationRules);
    setErrors(allErrors);
    setTouched(
      Object.keys(values).reduce(
        (acc, key) => ({ ...acc, [key]: true }),
        {} as Partial<Record<keyof T, boolean>>,
      ),
    );
    return Object.keys(allErrors).length === 0;
  }, [values, validationRules]);

  const reset = useCallback(
    (newValues?: T) => {
      setValues(newValues || initialValues);
      setErrors({});
      setTouched({});
    },
    [initialValues],
  );

  return {
    values,
    errors,
    touched,
    handleChange,
    handleBlur,
    validateAll,
    reset,
    setValues,
  };
};
