const { rateLimit } = require('express-rate-limit');
const config = require('../config/config');

const limitePositivo = (valor, porDefecto) => {
  const n = Number(valor);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : porDefecto;
};

const mensajeLimite = (message) => ({
  status: 'error',
  code: 'DEMASIADOS_INTENTOS',
  message,
});

const crearLimite = ({ windowMs, limit, message, skipSuccessfulRequests = false }) => rateLimit({
  windowMs,
  limit,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests,
  message: mensajeLimite(message),
});

// 10 intentos fallidos por IP cada 15 minutos; los login exitosos no consumen cupo.
const loginLimiter = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_LOGIN_RATE_LIMIT, 10),
  skipSuccessfulRequests: true,
  message: 'Demasiados intentos de inicio de sesión. Espera unos minutos e intenta de nuevo.',
});

const registerLimiter = crearLimite({
  windowMs: 60 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_REGISTER_RATE_LIMIT, 10),
  message: 'Demasiados registros desde esta conexión. Intenta más tarde.',
});

const verifyLimiter = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_VERIFY_RATE_LIMIT, 10),
  message: 'Demasiadas solicitudes de verificación. Espera unos minutos e intenta de nuevo.',
});

const recoveryLimiter = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_RECOVERY_RATE_LIMIT, 5),
  message: 'Demasiadas solicitudes. Espera unos minutos e intenta de nuevo.',
});

const mfaLimiter = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_MFA_RATE_LIMIT, 10),
  message: 'Demasiados intentos de verificación. Espera unos minutos.',
});

const sensitiveAuthLimiter = crearLimite({
  windowMs: 15 * 60 * 1000,
  limit: limitePositivo(process.env.AUTH_SENSITIVE_RATE_LIMIT, 10),
  message: 'Demasiadas solicitudes sensibles. Espera unos minutos e intenta de nuevo.',
});

/**
 * Fuerza HTTPS en producción. Confía exclusivamente en `req.secure`,
 * que ya respeta `app.set('trust proxy', ...)` de Express.
 */
const requireHttps = (req, res, next) => {
  if (!config.auth.enforceHttps) return next();
  if (req.secure) return next();

  return res.status(403).json({
    status: 'error',
    code: 'HTTPS_REQUERIDO',
    message: 'Esta API solo acepta conexiones seguras (HTTPS).',
  });
};

module.exports = {
  limitePositivo,
  loginLimiter,
  registerLimiter,
  verifyLimiter,
  recoveryLimiter,
  mfaLimiter,
  sensitiveAuthLimiter,
  requireHttps,
};
