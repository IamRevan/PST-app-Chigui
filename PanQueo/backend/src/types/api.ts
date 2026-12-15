import { Request } from 'express';

export type UserRole = 'admin' | 'desarrollador' | 'cocinero' | 'vendedor';

export type CurrencyCode = 'USD' | 'Bs' | 'EUR';

export interface AuthUser {
  id_usuario: number;
  nombre: string;
  apellido: string;
  email: string;
  pending_email?: string | null;
  telefono: string;
  rol: UserRole;
  activo: boolean;
  email_verificado_at?: Date | string | null;
  mfa_enabled?: boolean;
}

export interface AuthenticatedRequest extends Request {
  usuario?: AuthUser;
  sesionId?: string;
  authVia?: 'bearer' | 'cookie';
  sesion?: unknown;
}

export interface ApiSuccessResponse<T = unknown> {
  status: 'success';
  data: T;
  message?: string;
}

export interface ApiErrorResponse {
  status: 'error';
  message: string;
  code?: string;
  details?: unknown;
}
