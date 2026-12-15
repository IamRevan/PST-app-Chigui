import crypto from 'crypto';
import jwt, { JwtPayload, SignOptions } from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { Prisma, sesiones, tokens_auth, usuarios } from '@prisma/client';
import prisma from '../config/prisma';
import config from '../config/config';
import { validarPassword } from '../services/PasswordPolicy';
import { generarToken, hashToken } from '../services/TokenService';
import * as TotpService from '../services/TotpService';
import { registrarEvento } from '../services/AuditService';
import * as SessionService from '../services/SessionService';
import * as EmailService from '../services/EmailService';
import type { AuthenticatedRequest } from '../types/api';

// Hash de relleno: iguala el tiempo de respuesta cuando el correo no existe.
const DUMMY_HASH = '$2a$12$7B1k2lJW5vOcs2zfwCZPcODz.LCef5NKvAKo7H9a0nVgMJfIvtYja';

const MENSAJE_CREDENCIALES = 'Correo o contraseña incorrectos.';
const MENSAJE_REGISTRO =
  'Si los datos son válidos, enviaremos las instrucciones de verificación al correo indicado.';
const MENSAJE_RECUPERACION =
  'Si el correo está registrado, recibirás las instrucciones para restablecer tu contraseña.';

const TIPO_TOKEN_VERIFICACION = 'verificacion_email';
const TIPO_TOKEN_RECUPERACION = 'recuperacion_password';
const TIPO_TOKEN_MFA = 'mfa_challenge';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Costo objetivo de bcrypt. Los hashes sembrados con el valor antiguo (10) se
// actualizan de forma transparente la próxima vez que el usuario inicia sesión.
const BCRYPT_ROUNDS_OBJETIVO = 12;

interface MfaJwtPayload extends JwtPayload {
  id: number;
  scope: string;
  jti: string;
}

class ErrorControlado extends Error {
  status: number;
  code: string;
  data?: unknown;

  constructor(status: number, code: string, message: string, data?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const estaBloqueado = (usuario: Pick<usuarios, 'locked_until'>): boolean =>
  Boolean(usuario.locked_until && new Date(usuario.locked_until) > new Date());

const parsearDuracionMs = (valor: unknown, porDefectoMs = 5 * 60 * 1000): number => {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) return valor * 1000;
  const match = /^(\d+)\s*([smhd])?$/i.exec(String(valor || '').trim());
  if (!match) return porDefectoMs;
  const cantidad = parseInt(match[1], 10);
  const unidad = (match[2] || 's').toLowerCase();
  const factores: Record<string, number> = {
    s: 1000,
    m: 60000,
    h: 3600000,
    d: 86400000,
  };
  return cantidad * (factores[unidad] || 1000);
};

const normalizarEmail = (email: unknown): string => String(email || '').trim().toLowerCase();

const texto = (valor: unknown): string => String(valor ?? '').trim();

const respuestaError = (
  res: Response,
  status: number,
  codigo: string,
  message: string,
  data?: unknown
) =>
  res.status(status).json({
    status: 'error',
    code: codigo,
    message,
    ...(data ? { data } : {}),
  });

const esProduccion = (): boolean => config.nodeEnv === 'production';

const validarPasswordUsuario = (usuario: Pick<usuarios, 'password'>, password: unknown): Promise<boolean> =>
  bcrypt.compare(String(password ?? ''), usuario.password);

const costoBcrypt = (hash: unknown): number => {
  const coincidencia = /^\$2[aby]?\$(\d{2})\$/.exec(String(hash || ''));
  return coincidencia ? Number(coincidencia[1]) : 0;
};

const rehashPasswordSiNecesario = async (
  usuario: usuarios,
  password: string
): Promise<boolean> => {
  if (costoBcrypt(usuario.password) >= BCRYPT_ROUNDS_OBJETIVO) return false;

  try {
    const nuevoHash = await bcrypt.hash(password, BCRYPT_ROUNDS_OBJETIVO);
    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: { password: nuevoHash, updated_at: new Date() },
    });
    usuario.password = nuevoHash;
    console.log(
      `[auth] Hash de contraseña migrado a bcrypt ${BCRYPT_ROUNDS_OBJETIVO} (usuario ${usuario.id_usuario}).`
    );
    return true;
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[auth] No se pudo migrar el hash de la contraseña:', message);
    return false;
  }
};

const enlaceDe = (tipo: string, token: string): string => {
  const parametro = tipo === TIPO_TOKEN_VERIFICACION ? 'verify' : 'reset';
  return `${config.auth.appUrl}/?${parametro}=${encodeURIComponent(token)}`;
};

const registrarFalloLogin = async (
  usuario: usuarios,
  tx?: Prisma.TransactionClient
): Promise<{ failed_login_attempts: number; locked_until?: Date }> => {
  const ejecutar = async (client: Prisma.TransactionClient) => {
    const actual =
      (await client.usuarios.findUnique({ where: { id_usuario: usuario.id_usuario } })) || usuario;
    const intentos = Number(actual.failed_login_attempts || 0) + 1;
    const lockedUntil =
      intentos >= config.auth.maxFailedAttempts
        ? new Date(Date.now() + config.auth.lockoutMinutes * 60 * 1000)
        : undefined;

    await client.usuarios.update({
      where: { id_usuario: actual.id_usuario },
      data: {
        failed_login_attempts: intentos,
        ...(lockedUntil ? { locked_until: lockedUntil } : {}),
        updated_at: new Date(),
      },
    });

    usuario.failed_login_attempts = intentos;
    if (lockedUntil) usuario.locked_until = lockedUntil;
    return lockedUntil
      ? { failed_login_attempts: intentos, locked_until: lockedUntil }
      : { failed_login_attempts: intentos };
  };

  return tx ? ejecutar(tx) : prisma.$transaction(ejecutar);
};

const limpiarBloqueoVencido = async (
  usuario: usuarios | null | undefined,
  tx?: Prisma.TransactionClient
): Promise<void> => {
  if (!usuario?.locked_until) return;
  if (new Date(usuario.locked_until) > new Date()) return;
  const client = tx ?? prisma;
  await client.usuarios.update({
    where: { id_usuario: usuario.id_usuario },
    data: { locked_until: null, failed_login_attempts: 0, updated_at: new Date() },
  });
  usuario.locked_until = null;
  usuario.failed_login_attempts = 0;
};

const crearTokenPersistido = async ({
  usuario,
  tipo,
  destinoEmail = null,
}: {
  usuario: Pick<usuarios, 'id_usuario' | 'nombre' | 'email'>;
  tipo: string;
  destinoEmail?: string | null;
}): Promise<{ token: string; enlace: string }> => {
  const destinatario = destinoEmail || usuario.email;
  const ahora = new Date();

  await prisma.tokens_auth.updateMany({
    where: { id_usuario: usuario.id_usuario, tipo, usado_at: null },
    data: { usado_at: ahora },
  });

  const { token, hash } = generarToken();
  const ttlMs =
    tipo === TIPO_TOKEN_VERIFICACION
      ? config.auth.emailVerificationTtlHours * 60 * 60 * 1000
      : config.auth.passwordResetTtlMinutes * 60 * 1000;

  await prisma.tokens_auth.create({
    data: {
      id_usuario: usuario.id_usuario,
      tipo,
      token_hash: hash,
      expira_at: new Date(Date.now() + ttlMs),
      created_at: ahora,
    },
  });

  const enlace = enlaceDe(tipo, token);

  // El envío es asíncrono: la respuesta no debe esperar al SMTP ni revelar por
  // tiempos si el correo existe. EmailService nunca lanza hacia el controlador.
  EmailService.enviarCorreoAutenticacion({
    usuario: { nombre: usuario.nombre, email: destinatario },
    tipo,
    enlace,
  }).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    console.error('[auth] No se pudo enviar el correo de autenticación:', message);
  });

  if (!esProduccion() && !config.mail?.enabled) {
    console.log(`[auth] Enlace (${tipo}) para ${destinatario}: ${enlace}`);
  }

  return { token, enlace };
};

const buscarTokenVigente = async (token: string, tipo: string): Promise<tokens_auth | null> => {
  if (!token) return null;
  const registro = await prisma.tokens_auth.findFirst({
    where: { token_hash: hashToken(token), tipo, usado_at: null },
  });
  if (!registro) return null;
  if (new Date(registro.expira_at) <= new Date()) return null;
  return registro;
};

const emitirSesion = async ({
  req,
  res,
  usuario,
  via,
}: {
  req: AuthenticatedRequest;
  res: Response;
  usuario: usuarios;
  via: 'cookie' | 'bearer';
}): Promise<Response> => {
  const sesion = await SessionService.crearSesion({ usuario, req, res, via });

  return res.json({
    status: 'success',
    data: {
      user: SessionService.serializarUsuario(usuario),
      csrf_token: sesion.csrfToken,
      expira_at: sesion.expira,
      ...(via === 'bearer' ? { token: sesion.token } : {}),
    },
  });
};

const resolverVia = (req: AuthenticatedRequest): 'cookie' | 'bearer' =>
  SessionService.esClienteMovil(req) ? 'bearer' : 'cookie';

interface SegundoFactorResultado {
  ok: boolean;
  step?: number | null;
  codigosRestantes?: string[];
  usadoRecuperacion?: boolean;
}

/**
 * Valida TOTP o, si se permite, un código de recuperación de un solo uso.
 */
const verificarSegundoFactor = (
  usuario: Pick<usuarios, 'mfa_recovery_codes' | 'mfa_secret' | 'mfa_last_step'>,
  codigo: unknown,
  { permitirRecuperacion = true } = {}
): SegundoFactorResultado => {
  const limpio = texto(codigo);

  if (permitirRecuperacion) {
    const hashes = Array.isArray(usuario.mfa_recovery_codes)
      ? (usuario.mfa_recovery_codes as string[])
      : [];
    const indice = TotpService.indiceCodigoRecuperacion(limpio, hashes);
    if (indice >= 0) {
      return {
        ok: true,
        step: null,
        usadoRecuperacion: true,
        codigosRestantes: hashes.filter((_, i) => i !== indice),
      };
    }
  }

  const secretoPlano = TotpService.descifrarSecreto(usuario.mfa_secret);
  const resultado = TotpService.verificarCodigo(secretoPlano, limpio, {
    ultimoStep: usuario.mfa_last_step,
  });

  return { ok: resultado.ok, step: resultado.step ?? null, usadoRecuperacion: false };
};

// POST /auth/login
export const login = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const email = normalizarEmail(req.body?.email);
    const password = req.body?.password;

    if (!email || !password) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Correo y contraseña son obligatorios.');
    }

    const usuario = await prisma.usuarios.findUnique({ where: { email } });

    if (!usuario) {
      // Comparación falsa para no filtrar la existencia de la cuenta por tiempo.
      await bcrypt.compare(String(password), DUMMY_HASH);
      await registrarEvento({
        req,
        email,
        tipo: 'login_fallido',
        exito: false,
        detalle: { motivo: 'cuenta_inexistente' },
      });
      return respuestaError(res, 401, 'CREDENCIALES_INVALIDAS', MENSAJE_CREDENCIALES);
    }

    await limpiarBloqueoVencido(usuario);

    if (estaBloqueado(usuario)) {
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email,
        tipo: 'login_bloqueado',
        exito: false,
      });
      const minutos = Math.max(
        1,
        Math.ceil((new Date(usuario.locked_until!).getTime() - Date.now()) / 60000)
      );
      return res.status(429).json({
        status: 'error',
        code: 'CUENTA_BLOQUEADA',
        message: `Demasiados intentos fallidos. Intenta de nuevo en ${minutos} minuto${minutos === 1 ? '' : 's'}.`,
        data: { retry_after_minutos: minutos },
      });
    }

    const passwordValida = await validarPasswordUsuario(usuario, password);
    if (!passwordValida) {
      const cambios = await registrarFalloLogin(usuario);
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email,
        tipo: 'login_fallido',
        exito: false,
        detalle: { intentos: cambios.failed_login_attempts },
      });
      return respuestaError(res, 401, 'CREDENCIALES_INVALIDAS', MENSAJE_CREDENCIALES);
    }

    if (!usuario.activo) {
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email,
        tipo: 'login_rechazado',
        exito: false,
        detalle: { motivo: 'inactivo' },
      });
      return respuestaError(
        res,
        403,
        'CUENTA_INACTIVA',
        'Esta cuenta está desactivada. Contacta al administrador.'
      );
    }

    if (!usuario.email_verificado_at) {
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email,
        tipo: 'login_rechazado',
        exito: false,
        detalle: { motivo: 'email_no_verificado' },
      });
      return respuestaError(
        res,
        403,
        'EMAIL_NO_VERIFICADO',
        'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada o solicita un nuevo enlace.'
      );
    }

    // Migra hashes antiguos (bcrypt 10) a 12 sin pedir nada al usuario.
    await rehashPasswordSiNecesario(usuario, String(password));

    if (usuario.mfa_enabled) {
      const jti = crypto.randomUUID();
      const ahora = new Date();
      await prisma.tokens_auth.create({
        data: {
          id_usuario: usuario.id_usuario,
          tipo: TIPO_TOKEN_MFA,
          token_hash: hashToken(jti),
          expira_at: new Date(ahora.getTime() + parsearDuracionMs(config.auth.mfaTokenTtl)),
          created_at: ahora,
        },
      });

      const signOptions: SignOptions = {
        expiresIn: config.auth.mfaTokenTtl as SignOptions['expiresIn'],
        audience: 'mfa',
      };

      const mfaToken = jwt.sign(
        { id: usuario.id_usuario, scope: 'mfa', jti },
        config.jwt.secret,
        signOptions
      );

      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email,
        tipo: 'mfa_reto',
        exito: true,
      });

      return res.json({
        status: 'mfa_required',
        code: 'MFA_REQUERIDO',
        message: 'Ingresa el código de tu aplicación autenticadora.',
        data: { mfa_token: mfaToken, metodo: 'totp' },
      });
    }

    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: { failed_login_attempts: 0, locked_until: null, updated_at: new Date() },
    });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email,
      tipo: 'login_exitoso',
      exito: true,
    });
    return emitirSesion({ req, res, usuario, via: resolverVia(req) });
  } catch (error) {
    console.error('[auth] login:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/register
export const register = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const nombre = texto(req.body?.nombre);
    const apellido = texto(req.body?.apellido);
    const email = normalizarEmail(req.body?.email);
    const telefono = texto(req.body?.telefono);
    const password = req.body?.password;

    if (!nombre || !apellido || !email || !telefono || !password) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Completa todos los campos obligatorios.');
    }

    if (!EMAIL_RE.test(email)) {
      return respuestaError(res, 400, 'EMAIL_INVALIDO', 'Ingresa un correo electrónico válido.');
    }

    const politica = await validarPassword(password, { email, nombre });
    if (!politica.ok) {
      return respuestaError(res, 400, politica.codigo || 'PASSWORD_INVALIDA', politica.message || '');
    }

    const existe = await prisma.usuarios.findUnique({ where: { email } });

    if (existe) {
      // Respuesta genérica para no revelar qué correos ya están registrados.
      await registrarEvento({ req, email, tipo: 'registro_duplicado', exito: false });
      return res.status(201).json({
        status: 'success',
        message: MENSAJE_REGISTRO,
        data: { requiere_verificacion: true },
      });
    }

    const ahora = new Date();
    const passwordHash = await bcrypt.hash(String(password), BCRYPT_ROUNDS_OBJETIVO);

    const usuario = await prisma.usuarios.create({
      data: {
        nombre,
        apellido,
        email,
        telefono,
        password: passwordHash,
        rol: 'vendedor', // mínimo privilegio: el alta pública nunca concede admin
        activo: true,
        email_verificado_at: null,
        password_changed_at: ahora,
        created_at: ahora,
        updated_at: ahora,
      },
    });

    await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_VERIFICACION });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email,
      tipo: 'registro',
      exito: true,
    });

    return res.status(201).json({
      status: 'success',
      message: MENSAJE_REGISTRO,
      data: {
        requiere_verificacion: true,
      },
    });
  } catch (error) {
    console.error('[auth] register:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/verificar-email
export const verificarEmail = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const token = texto(req.body?.token);
    if (!token) {
      return respuestaError(
        res,
        400,
        'TOKEN_REQUERIDO',
        'El enlace de verificación no es válido o ya expiró.'
      );
    }

    const ahora = new Date();
    const { usuario, emailVerificado } = await prisma.$transaction(async (tx) => {
      const registro = await tx.tokens_auth.findFirst({
        where: { token_hash: hashToken(token), tipo: TIPO_TOKEN_VERIFICACION, usado_at: null },
      });

      if (!registro || new Date(registro.expira_at) <= ahora) {
        throw new ErrorControlado(
          400,
          'TOKEN_INVALIDO',
          'El enlace de verificación no es válido o ya expiró.'
        );
      }

      const resultadoConsumo = await tx.tokens_auth.updateMany({
        where: { id_token: registro.id_token, usado_at: null },
        data: { usado_at: ahora },
      });
      if (resultadoConsumo.count === 0) {
        throw new ErrorControlado(
          400,
          'TOKEN_INVALIDO',
          'El enlace de verificación no es válido o ya expiró.'
        );
      }

      const usuarioTx = await tx.usuarios.findUnique({
        where: { id_usuario: registro.id_usuario },
      });
      if (!usuarioTx) {
        throw new ErrorControlado(
          400,
          'TOKEN_INVALIDO',
          'El enlace de verificación no es válido o ya expiró.'
        );
      }

      let destino = usuarioTx.email;
      let usuarioFinal = usuarioTx;
      if (usuarioTx.pending_email) {
        const ocupado = await tx.usuarios.findFirst({
          where: {
            email: usuarioTx.pending_email,
            id_usuario: { not: usuarioTx.id_usuario },
          },
        });
        if (ocupado) {
          throw new ErrorControlado(
            409,
            'EMAIL_NO_DISPONIBLE',
            'Ese correo ya está en uso por otra cuenta.'
          );
        }
        destino = usuarioTx.pending_email;
        usuarioFinal = await tx.usuarios.update({
          where: { id_usuario: usuarioTx.id_usuario },
          data: {
            email: destino,
            pending_email: null,
            email_verificado_at: ahora,
            updated_at: ahora,
          },
        });
      } else if (!usuarioTx.email_verificado_at) {
        usuarioFinal = await tx.usuarios.update({
          where: { id_usuario: usuarioTx.id_usuario },
          data: { email_verificado_at: ahora, updated_at: ahora },
        });
      }

      return { usuario: usuarioFinal, emailVerificado: destino };
    });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: emailVerificado,
      tipo: 'email_verificado',
      exito: true,
    });

    return res.json({
      status: 'success',
      message: 'Correo verificado correctamente. Ya puedes iniciar sesión.',
    });
  } catch (error) {
    if (error instanceof ErrorControlado) {
      return respuestaError(res, error.status, error.code, error.message, error.data);
    }
    console.error('[auth] verificarEmail:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/reenviar-verificacion
export const reenviarVerificacion = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const email = normalizarEmail(req.body?.email);
    if (!email) {
      return respuestaError(res, 400, 'EMAIL_REQUERIDO', 'Ingresa tu correo electrónico.');
    }

    const usuario = await prisma.usuarios.findUnique({ where: { email } });

    if (usuario && !usuario.email_verificado_at && usuario.activo) {
      await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_VERIFICACION });
    }

    await registrarEvento({
      req,
      id_usuario: usuario?.id_usuario || null,
      email,
      tipo: 'verificacion_reenviada',
      exito: true,
    });

    return res.json({
      status: 'success',
      message:
        'Si el correo está registrado y pendiente de verificación, enviaremos un nuevo enlace.',
      data: {},
    });
  } catch (error) {
    console.error('[auth] reenviarVerificacion:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/solicitar-recuperacion
export const solicitarRecuperacion = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const email = normalizarEmail(req.body?.email);
    if (!email) {
      return respuestaError(res, 400, 'EMAIL_REQUERIDO', 'Ingresa tu correo electrónico.');
    }

    const usuario = await prisma.usuarios.findUnique({ where: { email } });

    if (usuario && usuario.activo) {
      await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_RECUPERACION });
    }

    await registrarEvento({
      req,
      id_usuario: usuario?.id_usuario || null,
      email,
      tipo: 'recuperacion_solicitada',
      exito: true,
    });

    return res.json({
      status: 'success',
      message: MENSAJE_RECUPERACION,
      data: {},
    });
  } catch (error) {
    console.error('[auth] solicitarRecuperacion:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/restablecer-password
export const restablecerPassword = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const token = texto(req.body?.token);
    const password = req.body?.password;

    if (!token || !password) {
      return respuestaError(
        res,
        400,
        'DATOS_REQUERIDOS',
        'El enlace no es válido o falta la nueva contraseña.'
      );
    }

    const registro = await buscarTokenVigente(token, TIPO_TOKEN_RECUPERACION);
    if (!registro) {
      return respuestaError(
        res,
        400,
        'TOKEN_INVALIDO',
        'El enlace no es válido o expiró. Solicita uno nuevo.'
      );
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: registro.id_usuario },
    });
    if (!usuario || !usuario.activo) {
      return respuestaError(
        res,
        400,
        'TOKEN_INVALIDO',
        'El enlace no es válido o expiró. Solicita uno nuevo.'
      );
    }

    const politica = await validarPassword(password, {
      email: usuario.email,
      nombre: usuario.nombre,
    });
    if (!politica.ok) {
      return respuestaError(res, 400, politica.codigo || 'PASSWORD_INVALIDA', politica.message || '');
    }

    if (await validarPasswordUsuario(usuario, password)) {
      return respuestaError(
        res,
        400,
        'PASSWORD_REPETIDA',
        'La nueva contraseña debe ser diferente a la anterior.'
      );
    }

    const ahora = new Date();
    const passwordHash = await bcrypt.hash(String(password), BCRYPT_ROUNDS_OBJETIVO);

    const usuarioActualizado = await prisma.$transaction(async (tx) => {
      const resultadoConsumo = await tx.tokens_auth.updateMany({
        where: {
          id_token: registro.id_token,
          usado_at: null,
          expira_at: { gt: ahora },
        },
        data: { usado_at: ahora },
      });
      if (resultadoConsumo.count === 0) {
        throw new ErrorControlado(
          400,
          'TOKEN_INVALIDO',
          'El enlace no es válido o expiró. Solicita uno nuevo.'
        );
      }

      const usuarioTx =
        (await tx.usuarios.findUnique({ where: { id_usuario: registro.id_usuario } })) || usuario;
      if (!usuarioTx || !usuarioTx.activo) {
        throw new ErrorControlado(
          400,
          'TOKEN_INVALIDO',
          'El enlace no es válido o expiró. Solicita uno nuevo.'
        );
      }

      const actualizado = await tx.usuarios.update({
        where: { id_usuario: usuarioTx.id_usuario },
        data: {
          password: passwordHash,
          password_changed_at: ahora,
          failed_login_attempts: 0,
          locked_until: null,
          updated_at: ahora,
        },
      });

      await tx.tokens_auth.updateMany({
        where: {
          id_usuario: usuarioTx.id_usuario,
          tipo: TIPO_TOKEN_RECUPERACION,
          usado_at: null,
        },
        data: { usado_at: ahora },
      });

      return actualizado;
    });

    await SessionService.revocarTodasLasSesiones(
      usuarioActualizado.id_usuario,
      'password_restablecida'
    );

    await registrarEvento({
      req,
      id_usuario: usuarioActualizado.id_usuario,
      email: usuarioActualizado.email,
      tipo: 'password_restablecida',
      exito: true,
    });

    return res.json({
      status: 'success',
      message: 'Contraseña actualizada. Inicia sesión con tu nueva contraseña.',
    });
  } catch (error) {
    if (error instanceof ErrorControlado) {
      return respuestaError(res, error.status, error.code, error.message, error.data);
    }
    console.error('[auth] restablecerPassword:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/mfa/verificar
export const verificarMfa = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const { mfa_token: mfaToken, code } = req.body || {};

    if (!mfaToken || !code) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Ingresa el código de verificación.');
    }

    let payload: MfaJwtPayload;
    try {
      payload = jwt.verify(String(mfaToken), config.jwt.secret, {
        audience: 'mfa',
      }) as MfaJwtPayload;
    } catch {
      return respuestaError(
        res,
        401,
        'MFA_TOKEN_INVALIDO',
        'La verificación expiró. Inicia sesión de nuevo.'
      );
    }

    if (payload.scope !== 'mfa' || !payload.jti) {
      return respuestaError(
        res,
        401,
        'MFA_TOKEN_INVALIDO',
        'La verificación expiró. Inicia sesión de nuevo.'
      );
    }

    const ahora = new Date();
    const resolucion = await prisma.$transaction(async (tx) => {
      const usuario = await tx.usuarios.findUnique({ where: { id_usuario: payload.id } });
      if (!usuario || !usuario.activo || !usuario.mfa_enabled || !usuario.mfa_secret) {
        return {
          error: {
            status: 401,
            code: 'MFA_TOKEN_INVALIDO',
            message: 'La verificación expiró. Inicia sesión de nuevo.',
          },
        };
      }

      await limpiarBloqueoVencido(usuario, tx);

      if (estaBloqueado(usuario)) {
        const minutos = Math.max(
          1,
          Math.ceil((new Date(usuario.locked_until!).getTime() - Date.now()) / 60000)
        );
        return {
          error: {
            status: 429,
            code: 'CUENTA_BLOQUEADA',
            message: `Demasiados intentos fallidos. Intenta de nuevo en ${minutos} minuto${minutos === 1 ? '' : 's'}.`,
            data: { retry_after_minutos: minutos },
          },
          audit: { tipo: 'mfa_bloqueado', usuario, exito: false },
        };
      }

      const tokenMfa = await tx.tokens_auth.findFirst({
        where: {
          token_hash: hashToken(payload.jti),
          id_usuario: usuario.id_usuario,
          tipo: TIPO_TOKEN_MFA,
          usado_at: null,
        },
      });
      if (!tokenMfa || new Date(tokenMfa.expira_at) <= ahora) {
        return {
          error: {
            status: 401,
            code: 'MFA_TOKEN_INVALIDO',
            message: 'La verificación expiró. Inicia sesión de nuevo.',
          },
        };
      }

      const resultado = verificarSegundoFactor(usuario, code);
      if (!resultado.ok) {
        const cambiosFallo = await registrarFalloLogin(usuario, tx);
        return {
          error: { status: 401, code: 'MFA_INVALIDO', message: 'Código de verificación inválido.' },
          audit: {
            tipo: 'mfa_fallido',
            usuario,
            exito: false,
            detalle: { intentos: cambiosFallo.failed_login_attempts },
          },
        };
      }

      const resultadoConsumo = await tx.tokens_auth.updateMany({
        where: { id_token: tokenMfa.id_token, usado_at: null },
        data: { usado_at: ahora },
      });
      if (resultadoConsumo.count === 0) {
        return {
          error: {
            status: 401,
            code: 'MFA_TOKEN_INVALIDO',
            message: 'La verificación expiró. Inicia sesión de nuevo.',
          },
        };
      }

      const usuarioActualizado = await tx.usuarios.update({
        where: { id_usuario: usuario.id_usuario },
        data: {
          failed_login_attempts: 0,
          locked_until: null,
          updated_at: ahora,
          ...(resultado.usadoRecuperacion
            ? { mfa_recovery_codes: resultado.codigosRestantes as Prisma.InputJsonValue }
            : { mfa_last_step: resultado.step ?? null }),
        },
      });

      return { ok: true as const, usuario: usuarioActualizado, resultado };
    });

    if ('error' in resolucion && resolucion.error) {
      if (resolucion.audit) {
        await registrarEvento({
          req,
          id_usuario: resolucion.audit.usuario.id_usuario,
          email: resolucion.audit.usuario.email,
          tipo: resolucion.audit.tipo,
          exito: resolucion.audit.exito,
          ...('detalle' in resolucion.audit && resolucion.audit.detalle
            ? { detalle: resolucion.audit.detalle }
            : {}),
        });
      }
      return respuestaError(
        res,
        resolucion.error.status,
        resolucion.error.code,
        resolucion.error.message,
        'data' in resolucion.error ? resolucion.error.data : undefined
      );
    }

    const { usuario, resultado } = resolucion;
    if (resultado.usadoRecuperacion) {
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email: usuario.email,
        tipo: 'mfa_recuperacion_usada',
        exito: true,
      });
    }
    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'login_exitoso',
      exito: true,
      detalle: { mfa: true },
    });

    return emitirSesion({ req, res, usuario, via: resolverVia(req) });
  } catch (error) {
    console.error('[auth] verificarMfa:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/mfa/estado
export const mfaEstado = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    const codigos = Array.isArray(usuario.mfa_recovery_codes) ? usuario.mfa_recovery_codes : [];

    return res.json({
      status: 'success',
      data: {
        habilitado: Boolean(usuario.mfa_enabled),
        pendiente: Boolean(usuario.mfa_pending_secret),
        codigos_restantes: codigos.length,
      },
    });
  } catch (error) {
    console.error('[auth] mfaEstado:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/mfa/iniciar
export const mfaIniciar = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const password = req.body?.password;
    if (!password) {
      return respuestaError(
        res,
        400,
        'PASSWORD_REQUERIDA',
        'Confirma tu contraseña para activar MFA.'
      );
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await validarPasswordUsuario(usuario, password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (usuario.mfa_enabled) {
      return respuestaError(res, 400, 'MFA_YA_ACTIVO', 'La verificación en dos pasos ya está activa.');
    }

    const secreto = TotpService.generarSecreto();
    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: {
        mfa_pending_secret: TotpService.cifrarSecreto(secreto),
        updated_at: new Date(),
      },
    });

    return res.json({
      status: 'success',
      data: {
        secreto,
        otpauth_uri: TotpService.otpauthUri({ secreto, email: usuario.email }),
        emisor: config.auth.mfaIssuer,
        algoritmo: 'SHA1',
        digitos: 6,
        periodo: 30,
      },
    });
  } catch (error) {
    console.error('[auth] mfaIniciar:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/mfa/activar
export const mfaActivar = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const code = texto(req.body?.code);
    if (!code) {
      return respuestaError(
        res,
        400,
        'CODIGO_REQUERIDO',
        'Ingresa el código de tu aplicación autenticadora.'
      );
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');
    if (!usuario.mfa_pending_secret) {
      return respuestaError(
        res,
        400,
        'MFA_SIN_INICIAR',
        'Primero inicia la configuración de MFA.'
      );
    }

    const secretoPendiente = TotpService.descifrarSecreto(usuario.mfa_pending_secret);
    const resultado = TotpService.verificarCodigo(secretoPendiente, code);
    if (!resultado.ok) {
      return respuestaError(
        res,
        400,
        'MFA_INVALIDO',
        'El código no es válido. Verifica la hora de tu dispositivo e intenta de nuevo.'
      );
    }

    const { codigos, hashes } = TotpService.generarCodigosRecuperacion();

    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: {
        mfa_secret: TotpService.cifrarSecreto(secretoPendiente),
        mfa_pending_secret: null,
        mfa_enabled: true,
        mfa_recovery_codes: hashes as Prisma.InputJsonValue,
        mfa_last_step: resultado.step ?? null,
        updated_at: new Date(),
      },
    });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'mfa_activado',
      exito: true,
    });

    return res.json({
      status: 'success',
      message: 'Verificación en dos pasos activada. Guarda tus códigos de recuperación.',
      data: { codigos_recuperacion: codigos },
    });
  } catch (error) {
    console.error('[auth] mfaActivar:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/mfa/desactivar
export const mfaDesactivar = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const password = req.body?.password;
    const code = texto(req.body?.code);
    if (!password || !code) {
      return respuestaError(
        res,
        400,
        'DATOS_REQUERIDOS',
        'Confirma tu contraseña e ingresa un código.'
      );
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await validarPasswordUsuario(usuario, password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (!usuario.mfa_enabled || !usuario.mfa_secret) {
      return respuestaError(
        res,
        400,
        'MFA_NO_ACTIVO',
        'La verificación en dos pasos no está activa.'
      );
    }

    const resultado = verificarSegundoFactor(usuario, code);
    if (!resultado.ok) {
      return respuestaError(res, 400, 'MFA_INVALIDO', 'Código de verificación inválido.');
    }

    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: {
        mfa_enabled: false,
        mfa_secret: null,
        mfa_pending_secret: null,
        mfa_recovery_codes: Prisma.DbNull,
        mfa_last_step: null,
        updated_at: new Date(),
      },
    });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'mfa_desactivado',
      exito: true,
    });

    return res.json({ status: 'success', message: 'Verificación en dos pasos desactivada.' });
  } catch (error) {
    console.error('[auth] mfaDesactivar:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/perfil
export const perfil = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    const sesion = req.sesion as sesiones | undefined;

    return res.json({
      status: 'success',
      data: {
        ...SessionService.serializarUsuario(usuario),
        sesion: sesion
          ? {
              creada_at: sesion.creada_at,
              expira_at: sesion.expira_at,
              via: req.authVia,
            }
          : null,
      },
    });
  } catch (error) {
    console.error('[auth] perfil:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error al obtener perfil');
  }
};

// PUT /auth/perfil
export const actualizarPerfil = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    const cambios: { nombre?: string; apellido?: string; telefono?: string } = {};
    if (req.body?.nombre !== undefined) cambios.nombre = texto(req.body.nombre);
    if (req.body?.apellido !== undefined) cambios.apellido = texto(req.body.apellido);
    if (req.body?.telefono !== undefined) cambios.telefono = texto(req.body.telefono);

    if (Object.values(cambios).some((valor) => !valor)) {
      return respuestaError(
        res,
        400,
        'DATOS_INVALIDOS',
        'Nombre, apellido y teléfono no pueden estar vacíos.'
      );
    }

    const actualizado = await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: { ...cambios, updated_at: new Date() },
    });

    return res.json({ status: 'success', data: SessionService.serializarUsuario(actualizado) });
  } catch (error) {
    console.error('[auth] actualizarPerfil:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error al actualizar perfil');
  }
};

// POST /auth/cambiar-password
export const cambiarPassword = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const actual = req.body?.password_actual;
    const nueva = req.body?.password_nueva;

    if (!actual || !nueva) {
      return respuestaError(
        res,
        400,
        'DATOS_REQUERIDOS',
        'Ingresa tu contraseña actual y la nueva.'
      );
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await validarPasswordUsuario(usuario, actual))) {
      await registrarEvento({
        req,
        id_usuario: usuario.id_usuario,
        email: usuario.email,
        tipo: 'cambio_password_rechazado',
        exito: false,
      });
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña actual no es correcta.');
    }

    const politica = await validarPassword(nueva, {
      email: usuario.email,
      nombre: usuario.nombre,
    });
    if (!politica.ok) {
      return respuestaError(res, 400, politica.codigo || 'PASSWORD_INVALIDA', politica.message || '');
    }

    if (await validarPasswordUsuario(usuario, nueva)) {
      return respuestaError(
        res,
        400,
        'PASSWORD_REPETIDA',
        'La nueva contraseña debe ser diferente a la actual.'
      );
    }

    const ahora = new Date();
    const passwordHash = await bcrypt.hash(String(nueva), BCRYPT_ROUNDS_OBJETIVO);

    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: {
        password: passwordHash,
        password_changed_at: ahora,
        updated_at: ahora,
      },
    });
    await SessionService.revocarTodasLasSesiones(
      usuario.id_usuario,
      'password_cambiada',
      req.sesionId ?? null
    );
    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'password_cambiada',
      exito: true,
    });

    return res.json({
      status: 'success',
      message: 'Contraseña actualizada. Cerramos las demás sesiones por seguridad.',
    });
  } catch (error) {
    console.error('[auth] cambiarPassword:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/cambiar-email
export const cambiarEmail = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const password = req.body?.password;
    const email = normalizarEmail(req.body?.email);

    if (!password || !email) {
      return respuestaError(
        res,
        400,
        'DATOS_REQUERIDOS',
        'Confirma tu contraseña e ingresa el nuevo correo.'
      );
    }
    if (!EMAIL_RE.test(email)) {
      return respuestaError(res, 400, 'EMAIL_INVALIDO', 'Ingresa un correo electrónico válido.');
    }

    const usuario = await prisma.usuarios.findUnique({
      where: { id_usuario: req.usuario!.id_usuario },
    });
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await validarPasswordUsuario(usuario, password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (email === normalizarEmail(usuario.email)) {
      return respuestaError(
        res,
        400,
        'EMAIL_SIN_CAMBIOS',
        'El correo es el mismo que ya tienes registrado.'
      );
    }

    const existe = await prisma.usuarios.findUnique({ where: { email } });
    if (existe) {
      return respuestaError(res, 409, 'EMAIL_NO_DISPONIBLE', 'No se pudo actualizar el correo.');
    }

    await prisma.usuarios.update({
      where: { id_usuario: usuario.id_usuario },
      data: { pending_email: email, updated_at: new Date() },
    });
    await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_VERIFICACION, destinoEmail: email });
    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'email_cambio_solicitado',
      exito: true,
      detalle: { nuevo_email: email },
    });

    return res.json({
      status: 'success',
      message:
        'Enviamos un enlace de verificación a tu nuevo correo. Tu dirección actual permanecerá activa hasta confirmarlo.',
      data: {
        requiere_verificacion: true,
        pending_email: email,
      },
    });
  } catch (error) {
    console.error('[auth] cambiarEmail:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/sesiones
export const listarSesiones = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const sesiones = await prisma.sesiones.findMany({
      where: {
        id_usuario: req.usuario!.id_usuario,
        revocada_at: null,
        expira_at: { gt: new Date() },
      },
      orderBy: { creada_at: 'desc' },
    });

    return res.json({
      status: 'success',
      data: sesiones.map((sesion) => ({
        id: sesion.id_sesion,
        actual: sesion.id_sesion === req.sesionId,
        creada_at: sesion.creada_at,
        expira_at: sesion.expira_at,
        ultima_actividad_at: sesion.ultima_actividad_at,
        ip: sesion.ip,
        user_agent: sesion.user_agent,
      })),
    });
  } catch (error) {
    console.error('[auth] listarSesiones:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// DELETE /auth/sesiones/:id
export const revocarSesionPorId = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const sesionId = String(req.params.id || '');
    if (!UUID_RE.test(sesionId)) {
      return respuestaError(res, 404, 'NO_ENCONTRADA', 'Sesión no encontrada.');
    }

    const sesion = await prisma.sesiones.findFirst({
      where: { id_sesion: sesionId, id_usuario: req.usuario!.id_usuario },
    });

    if (!sesion) return respuestaError(res, 404, 'NO_ENCONTRADA', 'Sesión no encontrada.');

    await SessionService.revocarSesion(sesion, 'revocada_por_usuario');
    if (sesion.id_sesion === req.sesionId) SessionService.limpiarCookies(res);
    await registrarEvento({
      req,
      id_usuario: req.usuario!.id_usuario,
      tipo: 'sesion_revocada',
      exito: true,
    });

    return res.json({ status: 'success', message: 'Sesión cerrada.' });
  } catch (error) {
    console.error('[auth] revocarSesionPorId:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/eventos
export const eventos = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const limite = Math.min(Math.max(parseInt(String(req.query.limit ?? ''), 10) || 20, 1), 100);
    const lista = await prisma.auth_eventos.findMany({
      where: { id_usuario: req.usuario!.id_usuario },
      orderBy: { created_at: 'desc' },
      take: limite,
    });

    const data = lista.map((item) => ({
      ...item,
      ...(typeof item.id_evento === 'bigint' ? { id_evento: Number(item.id_evento) } : {}),
    }));

    return res.json({ status: 'success', data });
  } catch (error) {
    console.error('[auth] eventos:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/logout
export const logout = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    if (req.sesion) await SessionService.revocarSesion(req.sesion as sesiones, 'logout');
    SessionService.limpiarCookies(res);
    await registrarEvento({
      req,
      id_usuario: req.usuario?.id_usuario || null,
      tipo: 'logout',
      exito: true,
    });
    return res.json({ status: 'success', message: 'Sesión cerrada.' });
  } catch (error) {
    console.error('[auth] logout:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/logout-todos
export const logoutTodos = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    await SessionService.revocarTodasLasSesiones(req.usuario!.id_usuario, 'logout_global');
    SessionService.limpiarCookies(res);
    await registrarEvento({
      req,
      id_usuario: req.usuario!.id_usuario,
      tipo: 'logout_global',
      exito: true,
    });
    return res.json({ status: 'success', message: 'Cerramos todas tus sesiones.' });
  } catch (error) {
    console.error('[auth] logoutTodos:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

export default {
  login,
  register,
  verificarEmail,
  reenviarVerificacion,
  solicitarRecuperacion,
  restablecerPassword,
  verificarMfa,
  mfaEstado,
  mfaIniciar,
  mfaActivar,
  mfaDesactivar,
  perfil,
  actualizarPerfil,
  cambiarPassword,
  cambiarEmail,
  listarSesiones,
  revocarSesionPorId,
  eventos,
  logout,
  logoutTodos,
};
