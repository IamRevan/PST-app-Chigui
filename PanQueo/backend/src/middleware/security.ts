import { NextFunction, Request, Response } from 'express';
import { rateLimit, RateLimitRequestHandler } from 'express-rate-limit';

interface SecurityConfigShape {
  auth: {
    enforceHttps: boolean;
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('../config/config') as SecurityConfigShape;

interface LimiteOpciones {
  windowMs: number;
  limit: number;
  message: string;
  skipSuccessfulRequests?: boolean;
}

export const limitePositivo = (valor: unknown, porDefecto: number): number => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : porDefecto;
};

const mensajeLimite = (message: string) => ({
  status: 'error',
  code: 'DEMASIADOS_INTENTOS',
  message,
});

const crearLimite = ({
  windowMs,
  limit,
  message,
  skipSuccessfulRequests = false,
}: LimiteOpciones): RateLimitRequestHandler =>
  rateLimit({
    windowMs,
    limit,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests,
    message: mensajeLimite(message),
  });

// 10 intentos fallidos por IP cada 15 minutos; los login exitosos no consumen cupo.
export const loginLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_LOGIN_RATE_LIMIT, 10),
  skipSuccessfulRequests: true,
  message: 'Demasiados intentos de inicio de sesión. Espera unos minutos e intenta de nuevo.',
});

export const registerLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 60 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_REGISTER_RATE_LIMIT, 10),
  message: 'Demasiados registros desde esta conexión. Intenta más tarde.',
});

export const verifyLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_VERIFY_RATE_LIMIT, 10),
  message: 'Demasiadas solicitudes de verificación. Espera unos minutos e intenta de nuevo.',
});

export const recoveryLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_RECOVERY_RATE_LIMIT, 5),
  message: 'Demasiadas solicitudes. Espera unos minutos e intenta de nuevo.',
});

export const mfaLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_MFA_RATE_LIMIT, 10),
  message: 'Demasiados intentos de verificación. Espera unos minutos.',
});

export const sensitiveAuthLimiter: RateLimitRequestHandler = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_SENSITIVE_RATE_LIMIT, 10),
  message: 'Demasiadas solicitudes sensibles. Espera unos minutos e intenta de nuevo.',
});

/**
 * Fuerza HTTPS en producción. Confía exclusivamente en `req.secure`,
 * que ya respeta `app.set('trust proxy', ...)` de Express.
 */
export const requireHttps = (req: Request, res: Response, next: NextFunction): void => {
  if (!config.auth.enforceHttps) {
    next();
    return;
  }
  if (req.secure) {
    next();
    return;
  }

  res.status(403).json({
    status: 'error',
    code: 'HTTPS_REQUERIDO',
    message: 'Esta API solo acepta conexiones seguras (HTTPS).',
  });
};

export default {
  limitePositivo,
  loginLimiter,
  registerLimiter,
  verifyLimiter,
  recoveryLimiter,
  mfaLimiter,
  sensitiveAuthLimiter,
  requireHttps,
};
