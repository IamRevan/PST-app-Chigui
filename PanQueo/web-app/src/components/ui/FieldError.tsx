interface FieldErrorProps {
  id: string;
  message?: string;
}

export function FieldError({ id, message }: FieldErrorProps) {
  if (!message) return null;
  return (
    <p id={id} role="alert" className="text-xs font-medium text-[var(--pq-danger-text)] mt-1">
      {message}
    </p>
  );
}
