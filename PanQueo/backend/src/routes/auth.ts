import { Router } from 'express';
import * as AuthController from '../controllers/AuthController';
import { authenticate } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { loginSchema, registerSchema } from '../validators/schemas';
import {
  loginLimiter,
  registerLimiter,
  verifyLimiter,
  recoveryLimiter,
  mfaLimiter,
  sensitiveAuthLimiter,
} from '../middleware/security';

const router: Router = Router();

// Públicas (con límite de intentos)
router.post('/login', loginLimiter, validate({ body: loginSchema }), AuthController.login);
router.post('/register', registerLimiter, validate({ body: registerSchema }), AuthController.register);
router.post('/verificar-email', verifyLimiter, AuthController.verificarEmail);
router.post('/reenviar-verificacion', verifyLimiter, AuthController.reenviarVerificacion);
router.post('/solicitar-recuperacion', recoveryLimiter, AuthController.solicitarRecuperacion);
router.post('/reset-password', recoveryLimiter, AuthController.solicitarRecuperacion);
router.post('/restablecer-password', recoveryLimiter, AuthController.restablecerPassword);
router.post('/mfa/verificar', mfaLimiter, AuthController.verificarMfa);

// Autenticadas
router.get('/perfil', authenticate, AuthController.perfil);
router.put('/perfil', authenticate, AuthController.actualizarPerfil);
router.post('/cambiar-password', authenticate, sensitiveAuthLimiter, AuthController.cambiarPassword);
router.post('/cambiar-email', authenticate, sensitiveAuthLimiter, AuthController.cambiarEmail);

// MFA
router.get('/mfa/estado', authenticate, AuthController.mfaEstado);
router.post('/mfa/iniciar', authenticate, sensitiveAuthLimiter, AuthController.mfaIniciar);
router.post('/mfa/activar', authenticate, sensitiveAuthLimiter, AuthController.mfaActivar);
router.post('/mfa/desactivar', authenticate, sensitiveAuthLimiter, AuthController.mfaDesactivar);

// Sesiones y monitoreo
router.get('/sesiones', authenticate, AuthController.listarSesiones);
router.delete('/sesiones/:id', authenticate, AuthController.revocarSesionPorId);
router.get('/eventos', authenticate, AuthController.eventos);
router.post('/logout', authenticate, AuthController.logout);
router.post('/logout-todos', authenticate, AuthController.logoutTodos);

export = router;
