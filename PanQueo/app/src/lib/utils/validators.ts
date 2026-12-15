export type ValidationRule<T = any> = (value: T) => string | null;

export const required = (value: unknown): string | null => {
  if (!value || (typeof value === 'string' && value.trim() === '')) {
    return 'Este campo es requerido';
  }
  return null;
};

export const isEmail = (value: string): string | null => {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  if (!re.test(value)) return 'Correo inválido';
  return null;
};

export const isPhone = (value: string): string | null => {
  const re = /^[\d\s\-+()]{7,15}$/;
  if (!re.test(value)) return 'Teléfono inválido';
  return null;
};

export const isCedula = (value: string): string | null => {
  const re = /^[VEJPG]\d{4,10}$/i;
  if (!re.test(value)) return 'Cédula inválida (ej: V12345678)';
  return null;
};

export const minLength =
  (min: number): ValidationRule<string> =>
  (value: string): string | null => {
    if (value && value.length < min) return `Mínimo ${min} caracteres`;
    return null;
  };

export const isPositiveNumber = (value: string | number): string | null => {
  const num = parseFloat(String(value ?? ''));
  if (isNaN(num) || num <= 0) return 'Debe ser un número positivo';
  return null;
};

export const validate = <T extends Record<string, any>>(
  values: T,
  rules: Partial<Record<keyof T, ValidationRule[]>>,
): Partial<Record<keyof T, string | null>> => {
  const errors: Partial<Record<keyof T, string | null>> = {};
  for (const [field, fieldRules] of Object.entries(rules) as [keyof T, ValidationRule[] | undefined][]) {
    if (!fieldRules) continue;
    for (const rule of fieldRules) {
      const error = rule(values[field]);
      if (error) {
        errors[field] = error;
        break;
      }
    }
  }
  return errors;
};
