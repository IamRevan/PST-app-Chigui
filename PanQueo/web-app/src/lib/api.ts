export class ApiError extends Error {
  status: number;
  code: string | null;
  data: unknown;

  constructor(
    message: string,
    { status = 0, code = null, data = null }: { status?: number; code?: string | null; data?: unknown } = {},
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

export interface ApiEnvelope<T = unknown> {
  status: string;
  code?: string;
  message?: string;
  data?: T;
  meta?: Record<string, unknown>;
}

const REAUTH_ENDPOINTS = [
  '/auth/cambiar-password',
  '/auth/mfa/iniciar',
  '/auth/mfa/desactivar',
  '/auth/cambiar-email',
];

const NO_LOGOUT_401_CODES = new Set([
  'PASSWORD_INCORRECTA',
  'CREDENCIALES_INVALIDAS',
  'MFA_INVALIDO',
]);

const FORCE_LOGOUT_401_CODES = new Set([
  'NO_AUTENTICADO',
  'SESION_REVOCADA',
  'SESION_EXPIRADA',
  'TOKEN_INVALIDO',
]);

let unauthorizedHandler: ((code: string | null) => void) | null = null;

export function setUnauthorizedHandler(fn: ((code: string | null) => void) | null): void {
  unauthorizedHandler = fn;
}

export function getApiBase(): string {
  const saved = (localStorage.getItem('API_BASE') || '').trim();
  if (saved && (saved.startsWith('/') || /^https?:\/\//i.test(saved))) {
    return saved.replace(/\/+$/, '');
  }
  return '/api';
}

export function getCookie(name: string): string | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = document.cookie.match(new RegExp(`(?:^|; )${escaped}=([^;]*)`));
  return match ? decodeURIComponent(match[1]) : null;
}

export function fechaLocalYMD(fecha: Date | string = new Date()): string {
  const d = new Date(fecha);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export interface ApiFetchOptions extends RequestInit {
  skipAuthRedirect?: boolean;
}

export async function apiFetch<T = unknown>(
  endpoint: string,
  options: ApiFetchOptions = {},
): Promise<ApiEnvelope<T>> {
  const { skipAuthRedirect = false, ...rest } = options;
  const method = (rest.method || 'GET').toUpperCase();
  const headers = new Headers(rest.headers || {});

  if (rest.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
    const csrf = getCookie('pq_csrf');
    if (csrf) {
      headers.set('X-CSRF-Token', csrf);
    }
  }

  let response: Response;
  try {
    response = await fetch(`${getApiBase()}${endpoint}`, {
      ...rest,
      method,
      headers,
      credentials: 'include',
    });
  } catch {
    throw new ApiError(
      'No se pudo conectar con el servidor. Revisa tu conexión e intenta de nuevo.',
      { code: 'SIN_CONEXION' },
    );
  }

  const raw = await response.text();
  let parsed: Record<string, unknown> | null = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw) as Record<string, unknown>;
    } catch {
      parsed = { message: raw };
    }
  }

  if (!response.ok) {
    const code = typeof parsed?.code === 'string' ? parsed.code : null;
    const message = typeof parsed?.message === 'string' ? parsed.message : `Error ${response.status}`;
    const error = new ApiError(message, {
      status: response.status,
      code,
      data: parsed?.data ?? null,
    });

    const isReauthRoute = REAUTH_ENDPOINTS.some((p) => endpoint.startsWith(p));
    const keepSession =
      NO_LOGOUT_401_CODES.has(code ?? '') ||
      (isReauthRoute && !FORCE_LOGOUT_401_CODES.has(code ?? ''));

    if (response.status === 401 && !skipAuthRedirect && !keepSession && unauthorizedHandler) {
      unauthorizedHandler(code);
    }

    throw error;
  }

  return (parsed as unknown as ApiEnvelope<T>) ?? { status: 'success' };
}
