const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { Op } = require('sequelize');
const config = require('../config/config');
const { sequelize, Usuario, Sesion, TokenAuth, AuthEvento } = require('../models');
const { validarPassword } = require('../services/PasswordPolicy');
const { generarToken, hashToken } = require('../services/TokenService');
const TotpService = require('../services/TotpService');
const { registrarEvento } = require('../services/AuditService');
const SessionService = require('../services/SessionService');
const EmailService = require('../services/EmailService');

// Hash de relleno: iguala el tiempo de respuesta cuando el correo no existe.
const DUMMY_HASH = '$2a$12$7B1k2lJW5vOcs2zfwCZPcODz.LCef5NKvAKo7H9a0nVgMJfIvtYja';

const MENSAJE_CREDENCIALES = 'Correo o contraseña incorrectos.';
const MENSAJE_REGISTRO = 'Si los datos son válidos, enviaremos las instrucciones de verificación al correo indicado.';
const MENSAJE_RECUPERACION = 'Si el correo está registrado, recibirás las instrucciones para restablecer tu contraseña.';

const TIPO_TOKEN_VERIFICACION = 'verificacion_email';
const TIPO_TOKEN_RECUPERACION = 'recuperacion_password';
const TIPO_TOKEN_MFA = 'mfa_challenge';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

class ErrorControlado extends Error {
  constructor(status, code, message, data) {
    super(message);
    this.status = status;
    this.code = code;
    this.data = data;
  }
}

const conTransaccion = async (fn) => {
  if (sequelize && typeof sequelize.transaction === 'function') {
    return sequelize.transaction(fn);
  }
  return fn(null);
};

const opcionesLock = (t) => (t ? { transaction: t, lock: t.LOCK?.UPDATE } : {});

const estaBloqueado = (usuario) => (
  usuario.estaBloqueado
    ? usuario.estaBloqueado()
    : Boolean(usuario.locked_until && new Date(usuario.locked_until) > new Date())
);

const parsearDuracionMs = (valor, porDefectoMs = 5 * 60 * 1000) => {
  if (typeof valor === 'number' && Number.isFinite(valor) && valor > 0) return valor * 1000;
  const match = /^(\d+)\s*([smhd])?$/i.exec(String(valor || '').trim());
  if (!match) return porDefectoMs;
  const cantidad = parseInt(match[1], 10);
  const unidad = (match[2] || 's').toLowerCase();
  const factores = { s: 1000, m: 60000, h: 3600000, d: 86400000 };
  return cantidad * (factores[unidad] || 1000);
};

const normalizarEmail = (email) => String(email || '').trim().toLowerCase();

const texto = (valor) => String(valor ?? '').trim();

const respuestaError = (res, status, codigo, message, data) => res.status(status).json({
  status: 'error',
  code: codigo,
  message,
  ...(data ? { data } : {}),
});

const esProduccion = () => config.nodeEnv === 'production';

// Costo objetivo de bcrypt. Los hashes sembrados con el valor antiguo (10) se
// actualizan de forma transparente la próxima vez que el usuario inicia sesión.
const BCRYPT_ROUNDS_OBJETIVO = 12;

const costoBcrypt = (hash) => {
  const coincidencia = /^\$2[aby]?\$(\d{2})\$/.exec(String(hash || ''));
  return coincidencia ? Number(coincidencia[1]) : 0;
};

const rehashPasswordSiNecesario = async (usuario, password) => {
  if (costoBcrypt(usuario.password) >= BCRYPT_ROUNDS_OBJETIVO) return false;
  if (typeof usuario.save !== 'function') return false;

  try {
    // El hook beforeUpdate del modelo aplica bcrypt con el costo configurado.
    usuario.password = password;
    await usuario.save();
    console.log(`[auth] Hash de contraseña migrado a bcrypt ${BCRYPT_ROUNDS_OBJETIVO} (usuario ${usuario.id_usuario}).`);
    return true;
  } catch (error) {
    console.error('[auth] No se pudo migrar el hash de la contraseña:', error.message);
    return false;
  }
};

const enlaceDe = (tipo, token) => {
  const parametro = tipo === TIPO_TOKEN_VERIFICACION ? 'verify' : 'reset';
  return `${config.auth.appUrl}/?${parametro}=${encodeURIComponent(token)}`;
};

const registrarFalloLogin = async (usuario, transaccion = null) => {
  const ejecutar = async (t) => {
    const actual = (await Usuario.findByPk(usuario.id_usuario, opcionesLock(t))) || usuario;
    const intentos = Number(actual.failed_login_attempts || 0) + 1;
    const cambios = { failed_login_attempts: intentos };

    if (intentos >= config.auth.maxFailedAttempts) {
      cambios.locked_until = new Date(Date.now() + config.auth.lockoutMinutes * 60 * 1000);
    }

    await actual.update(cambios, t ? { transaction: t } : undefined);
    usuario.failed_login_attempts = intentos;
    if (cambios.locked_until) usuario.locked_until = cambios.locked_until;
    return cambios;
  };

  return transaccion ? ejecutar(transaccion) : conTransaccion(ejecutar);
};

const limpiarBloqueoVencido = async (usuario, t = null) => {
  if (!usuario?.locked_until) return;
  if (new Date(usuario.locked_until) > new Date()) return;
  await usuario.update({ locked_until: null, failed_login_attempts: 0 }, t ? { transaction: t } : undefined);
  usuario.locked_until = null;
  usuario.failed_login_attempts = 0;
};

const crearTokenPersistido = async ({ usuario, tipo, destinoEmail = null }) => {
  const destinatario = destinoEmail || usuario.email;

  await TokenAuth.update(
    { usado_at: new Date() },
    { where: { id_usuario: usuario.id_usuario, tipo, usado_at: null } }
  );

  const { token, hash } = generarToken();
  const ttlMs = tipo === TIPO_TOKEN_VERIFICACION
    ? config.auth.emailVerificationTtlHours * 60 * 60 * 1000
    : config.auth.passwordResetTtlMinutes * 60 * 1000;

  await TokenAuth.create({
    id_usuario: usuario.id_usuario,
    tipo,
    token_hash: hash,
    expira_at: new Date(Date.now() + ttlMs),
    created_at: new Date(),
  });

  const enlace = enlaceDe(tipo, token);

  // El envío es asíncrono: la respuesta no debe esperar al SMTP ni revelar por
  // tiempos si el correo existe. EmailService nunca lanza hacia el controlador.
  EmailService.enviarCorreoAutenticacion({
    usuario: { nombre: usuario.nombre, email: destinatario },
    tipo,
    enlace,
  }).catch((error) => {
    console.error('[auth] No se pudo enviar el correo de autenticación:', error.message);
  });

  if (!esProduccion() && !config.mail?.enabled) {
    console.log(`[auth] Enlace (${tipo}) para ${destinatario}: ${enlace}`);
  }

  return { token, enlace };
};

const buscarTokenVigente = async (token, tipo) => {
  if (!token) return null;
  const registro = await TokenAuth.findOne({
    where: { token_hash: hashToken(token), tipo, usado_at: null },
  });
  if (!registro) return null;
  if (new Date(registro.expira_at) <= new Date()) return null;
  return registro;
};

const emitirSesion = async ({ req, res, usuario, via }) => {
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

const resolverVia = (req) => (SessionService.esClienteMovil(req) ? 'bearer' : 'cookie');

/**
 * Valida TOTP o, si se permite, un código de recuperación de un solo uso.
 * @returns {{ok: boolean, step?: number|null, codigosRestantes?: string[], usadoRecuperacion?: boolean}}
 */
const verificarSegundoFactor = (usuario, codigo, { permitirRecuperacion = true } = {}) => {
  const limpio = texto(codigo);

  if (permitirRecuperacion) {
    const hashes = Array.isArray(usuario.mfa_recovery_codes) ? usuario.mfa_recovery_codes : [];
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
exports.login = async (req, res) => {
  try {
    const email = normalizarEmail(req.body?.email);
    const password = req.body?.password;

    if (!email || !password) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Correo y contraseña son obligatorios.');
    }

    const usuario = await Usuario.findOne({ where: { email } });

    if (!usuario) {
      // Comparación falsa para no filtrar la existencia de la cuenta por tiempo.
      await bcrypt.compare(String(password), DUMMY_HASH);
      await registrarEvento({ req, email, tipo: 'login_fallido', exito: false, detalle: { motivo: 'cuenta_inexistente' } });
      return respuestaError(res, 401, 'CREDENCIALES_INVALIDAS', MENSAJE_CREDENCIALES);
    }

    await limpiarBloqueoVencido(usuario);

    if (estaBloqueado(usuario)) {
      await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'login_bloqueado', exito: false });
      const minutos = Math.max(1, Math.ceil((new Date(usuario.locked_until) - Date.now()) / 60000));
      return res.status(429).json({
        status: 'error',
        code: 'CUENTA_BLOQUEADA',
        message: `Demasiados intentos fallidos. Intenta de nuevo en ${minutos} minuto${minutos === 1 ? '' : 's'}.`,
        data: { retry_after_minutos: minutos },
      });
    }

    const passwordValida = await usuario.validarPassword(password);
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
      await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'login_rechazado', exito: false, detalle: { motivo: 'inactivo' } });
      return respuestaError(res, 403, 'CUENTA_INACTIVA', 'Esta cuenta está desactivada. Contacta al administrador.');
    }

    if (!usuario.email_verificado_at) {
      await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'login_rechazado', exito: false, detalle: { motivo: 'email_no_verificado' } });
      return respuestaError(
        res,
        403,
        'EMAIL_NO_VERIFICADO',
        'Debes verificar tu correo antes de iniciar sesión. Revisa tu bandeja de entrada o solicita un nuevo enlace.'
      );
    }

    // Migra hashes antiguos (bcrypt 10) a 12 sin pedir nada al usuario.
    await rehashPasswordSiNecesario(usuario, password);

    if (usuario.mfa_enabled) {
      const jti = crypto.randomUUID();
      const ahora = new Date();
      await TokenAuth.create({
        id_usuario: usuario.id_usuario,
        tipo: TIPO_TOKEN_MFA,
        token_hash: hashToken(jti),
        expira_at: new Date(ahora.getTime() + parsearDuracionMs(config.auth.mfaTokenTtl)),
        created_at: ahora,
      });

      const mfaToken = jwt.sign(
        { id: usuario.id_usuario, scope: 'mfa', jti },
        config.jwt.secret,
        { expiresIn: config.auth.mfaTokenTtl, audience: 'mfa' }
      );

      await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'mfa_reto', exito: true });

      return res.json({
        status: 'mfa_required',
        code: 'MFA_REQUERIDO',
        message: 'Ingresa el código de tu aplicación autenticadora.',
        data: { mfa_token: mfaToken, metodo: 'totp' },
      });
    }

    await usuario.update({ failed_login_attempts: 0, locked_until: null });

    await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'login_exitoso', exito: true });
    return emitirSesion({ req, res, usuario, via: resolverVia(req) });
  } catch (error) {
    console.error('[auth] login:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/register
exports.register = async (req, res) => {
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
      return respuestaError(res, 400, politica.codigo, politica.message);
    }

    const existe = await Usuario.findOne({ where: { email } });

    if (existe) {
      // Respuesta genérica para no revelar qué correos ya están registrados.
      await registrarEvento({ req, email, tipo: 'registro_duplicado', exito: false });
      return res.status(201).json({
        status: 'success',
        message: MENSAJE_REGISTRO,
        data: { requiere_verificacion: true },
      });
    }

    const usuario = await Usuario.create({
      nombre,
      apellido,
      email,
      telefono,
      password,
      rol: 'vendedor', // mínimo privilegio: el alta pública nunca concede admin
      email_verificado_at: null,
      password_changed_at: new Date(),
    });

    await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_VERIFICACION });

    await registrarEvento({ req, id_usuario: usuario.id_usuario, email, tipo: 'registro', exito: true });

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
exports.verificarEmail = async (req, res) => {
  try {
    const token = texto(req.body?.token);
    if (!token) {
      return respuestaError(res, 400, 'TOKEN_REQUERIDO', 'El enlace de verificación no es válido o ya expiró.');
    }

    const ahora = new Date();
    const { usuario, emailVerificado } = await conTransaccion(async (t) => {
      const registro = await TokenAuth.findOne({
        where: { token_hash: hashToken(token), tipo: TIPO_TOKEN_VERIFICACION, usado_at: null },
        ...opcionesLock(t),
      });

      if (!registro || new Date(registro.expira_at) <= ahora) {
        throw new ErrorControlado(400, 'TOKEN_INVALIDO', 'El enlace de verificación no es válido o ya expiró.');
      }

      const resultadoConsumo = await TokenAuth.update(
        { usado_at: ahora },
        {
          where: { id_token: registro.id_token, usado_at: null },
          ...(t ? { transaction: t } : {}),
        }
      );
      if (Array.isArray(resultadoConsumo) && resultadoConsumo[0] === 0) {
        throw new ErrorControlado(400, 'TOKEN_INVALIDO', 'El enlace de verificación no es válido o ya expiró.');
      }

      const usuarioTx = await Usuario.findByPk(registro.id_usuario, opcionesLock(t));
      if (!usuarioTx) {
        throw new ErrorControlado(400, 'TOKEN_INVALIDO', 'El enlace de verificación no es válido o ya expiró.');
      }

      let destino = usuarioTx.email;
      if (usuarioTx.pending_email) {
        const ocupado = await Usuario.findOne({
          where: { email: usuarioTx.pending_email, id_usuario: { [Op.ne]: usuarioTx.id_usuario } },
          ...(t ? { transaction: t } : {}),
        });
        if (ocupado) {
          throw new ErrorControlado(409, 'EMAIL_NO_DISPONIBLE', 'Ese correo ya está en uso por otra cuenta.');
        }
        destino = usuarioTx.pending_email;
        await usuarioTx.update(
          { email: destino, pending_email: null, email_verificado_at: ahora },
          t ? { transaction: t } : undefined
        );
      } else if (!usuarioTx.email_verificado_at) {
        await usuarioTx.update(
          { email_verificado_at: ahora },
          t ? { transaction: t } : undefined
        );
      }

      return { usuario: usuarioTx, emailVerificado: destino };
    });

    await registrarEvento({ req, id_usuario: usuario.id_usuario, email: emailVerificado, tipo: 'email_verificado', exito: true });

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
exports.reenviarVerificacion = async (req, res) => {
  try {
    const email = normalizarEmail(req.body?.email);
    if (!email) {
      return respuestaError(res, 400, 'EMAIL_REQUERIDO', 'Ingresa tu correo electrónico.');
    }

    const usuario = await Usuario.findOne({ where: { email } });

    if (usuario && !usuario.email_verificado_at && usuario.activo) {
      await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_VERIFICACION });
    }

    await registrarEvento({ req, id_usuario: usuario?.id_usuario || null, email, tipo: 'verificacion_reenviada', exito: true });

    return res.json({
      status: 'success',
      message: 'Si el correo está registrado y pendiente de verificación, enviaremos un nuevo enlace.',
      data: {},
    });
  } catch (error) {
    console.error('[auth] reenviarVerificacion:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/solicitar-recuperacion
exports.solicitarRecuperacion = async (req, res) => {
  try {
    const email = normalizarEmail(req.body?.email);
    if (!email) {
      return respuestaError(res, 400, 'EMAIL_REQUERIDO', 'Ingresa tu correo electrónico.');
    }

    const usuario = await Usuario.findOne({ where: { email } });

    if (usuario && usuario.activo) {
      await crearTokenPersistido({ usuario, tipo: TIPO_TOKEN_RECUPERACION });
    }

    await registrarEvento({ req, id_usuario: usuario?.id_usuario || null, email, tipo: 'recuperacion_solicitada', exito: true });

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
exports.restablecerPassword = async (req, res) => {
  try {
    const token = texto(req.body?.token);
    const password = req.body?.password;

    if (!token || !password) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'El enlace no es válido o falta la nueva contraseña.');
    }

    const registro = await buscarTokenVigente(token, TIPO_TOKEN_RECUPERACION);
    if (!registro) {
      return respuestaError(res, 400, 'TOKEN_INVALIDO', 'El enlace no es válido o expiró. Solicita uno nuevo.');
    }

    const usuario = await Usuario.findByPk(registro.id_usuario);
    if (!usuario || !usuario.activo) {
      return respuestaError(res, 400, 'TOKEN_INVALIDO', 'El enlace no es válido o expiró. Solicita uno nuevo.');
    }

    const politica = await validarPassword(password, { email: usuario.email, nombre: usuario.nombre });
    if (!politica.ok) {
      return respuestaError(res, 400, politica.codigo, politica.message);
    }

    if (await usuario.validarPassword(password)) {
      return respuestaError(res, 400, 'PASSWORD_REPETIDA', 'La nueva contraseña debe ser diferente a la anterior.');
    }

    const ahora = new Date();
    const usuarioActualizado = await conTransaccion(async (t) => {
      const resultadoConsumo = await TokenAuth.update(
        { usado_at: ahora },
        {
          where: {
            id_token: registro.id_token,
            usado_at: null,
            expira_at: { [Op.gt]: ahora },
          },
          ...(t ? { transaction: t } : {}),
        }
      );
      if (Array.isArray(resultadoConsumo) && resultadoConsumo[0] === 0) {
        throw new ErrorControlado(400, 'TOKEN_INVALIDO', 'El enlace no es válido o expiró. Solicita uno nuevo.');
      }

      const usuarioTx = (await Usuario.findByPk(registro.id_usuario, opcionesLock(t))) || usuario;
      if (!usuarioTx || !usuarioTx.activo) {
        throw new ErrorControlado(400, 'TOKEN_INVALIDO', 'El enlace no es válido o expiró. Solicita uno nuevo.');
      }

      await usuarioTx.update({
        password,
        password_changed_at: ahora,
        failed_login_attempts: 0,
        locked_until: null,
      }, t ? { transaction: t } : undefined);

      await TokenAuth.update(
        { usado_at: ahora },
        {
          where: { id_usuario: usuarioTx.id_usuario, tipo: TIPO_TOKEN_RECUPERACION, usado_at: null },
          ...(t ? { transaction: t } : {}),
        }
      );

      return usuarioTx;
    });

    await SessionService.revocarTodasLasSesiones(usuarioActualizado.id_usuario, 'password_restablecida');

    await registrarEvento({ req, id_usuario: usuarioActualizado.id_usuario, email: usuarioActualizado.email, tipo: 'password_restablecida', exito: true });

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
exports.verificarMfa = async (req, res) => {
  try {
    const { mfa_token: mfaToken, code } = req.body || {};

    if (!mfaToken || !code) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Ingresa el código de verificación.');
    }

    let payload;
    try {
      payload = jwt.verify(mfaToken, config.jwt.secret, { audience: 'mfa' });
    } catch (error) {
      return respuestaError(res, 401, 'MFA_TOKEN_INVALIDO', 'La verificación expiró. Inicia sesión de nuevo.');
    }

    if (payload.scope !== 'mfa' || !payload.jti) {
      return respuestaError(res, 401, 'MFA_TOKEN_INVALIDO', 'La verificación expiró. Inicia sesión de nuevo.');
    }

    const ahora = new Date();
    const resolucion = await conTransaccion(async (t) => {
      const usuario = await Usuario.findByPk(payload.id, opcionesLock(t));
      if (!usuario || !usuario.activo || !usuario.mfa_enabled || !usuario.mfa_secret) {
        return { error: { status: 401, code: 'MFA_TOKEN_INVALIDO', message: 'La verificación expiró. Inicia sesión de nuevo.' } };
      }

      await limpiarBloqueoVencido(usuario, t);

      if (estaBloqueado(usuario)) {
        const minutos = Math.max(1, Math.ceil((new Date(usuario.locked_until) - Date.now()) / 60000));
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

      const tokenMfa = await TokenAuth.findOne({
        where: {
          token_hash: hashToken(payload.jti),
          id_usuario: usuario.id_usuario,
          tipo: TIPO_TOKEN_MFA,
          usado_at: null,
        },
        ...opcionesLock(t),
      });
      if (!tokenMfa || new Date(tokenMfa.expira_at) <= ahora) {
        return { error: { status: 401, code: 'MFA_TOKEN_INVALIDO', message: 'La verificación expiró. Inicia sesión de nuevo.' } };
      }

      const resultado = verificarSegundoFactor(usuario, code);
      if (!resultado.ok) {
        const cambiosFallo = await registrarFalloLogin(usuario, t);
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

      const resultadoConsumo = await TokenAuth.update(
        { usado_at: ahora },
        {
          where: { id_token: tokenMfa.id_token, usado_at: null },
          ...(t ? { transaction: t } : {}),
        }
      );
      if (Array.isArray(resultadoConsumo) && resultadoConsumo[0] === 0) {
        return { error: { status: 401, code: 'MFA_TOKEN_INVALIDO', message: 'La verificación expiró. Inicia sesión de nuevo.' } };
      }

      const cambios = { failed_login_attempts: 0, locked_until: null };
      if (resultado.usadoRecuperacion) {
        cambios.mfa_recovery_codes = resultado.codigosRestantes;
      } else {
        cambios.mfa_last_step = resultado.step;
      }

      await usuario.update(cambios, t ? { transaction: t } : undefined);
      return { ok: true, usuario, resultado };
    });

    if (resolucion.error) {
      if (resolucion.audit) {
        await registrarEvento({
          req,
          id_usuario: resolucion.audit.usuario.id_usuario,
          email: resolucion.audit.usuario.email,
          tipo: resolucion.audit.tipo,
          exito: resolucion.audit.exito,
          ...(resolucion.audit.detalle ? { detalle: resolucion.audit.detalle } : {}),
        });
      }
      return respuestaError(
        res,
        resolucion.error.status,
        resolucion.error.code,
        resolucion.error.message,
        resolucion.error.data
      );
    }

    const { usuario, resultado } = resolucion;
    if (resultado.usadoRecuperacion) {
      await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'mfa_recuperacion_usada', exito: true });
    }
    await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'login_exitoso', exito: true, detalle: { mfa: true } });

    return emitirSesion({ req, res, usuario, via: resolverVia(req) });
  } catch (error) {
    console.error('[auth] verificarMfa:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/mfa/estado
exports.mfaEstado = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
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
exports.mfaIniciar = async (req, res) => {
  try {
    const password = req.body?.password;
    if (!password) {
      return respuestaError(res, 400, 'PASSWORD_REQUERIDA', 'Confirma tu contraseña para activar MFA.');
    }

    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await usuario.validarPassword(password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (usuario.mfa_enabled) {
      return respuestaError(res, 400, 'MFA_YA_ACTIVO', 'La verificación en dos pasos ya está activa.');
    }

    const secreto = TotpService.generarSecreto();
    await usuario.update({ mfa_pending_secret: TotpService.cifrarSecreto(secreto) });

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
exports.mfaActivar = async (req, res) => {
  try {
    const code = texto(req.body?.code);
    if (!code) {
      return respuestaError(res, 400, 'CODIGO_REQUERIDO', 'Ingresa el código de tu aplicación autenticadora.');
    }

    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');
    if (!usuario.mfa_pending_secret) {
      return respuestaError(res, 400, 'MFA_SIN_INICIAR', 'Primero inicia la configuración de MFA.');
    }

    const secretoPendiente = TotpService.descifrarSecreto(usuario.mfa_pending_secret);
    const resultado = TotpService.verificarCodigo(secretoPendiente, code);
    if (!resultado.ok) {
      return respuestaError(res, 400, 'MFA_INVALIDO', 'El código no es válido. Verifica la hora de tu dispositivo e intenta de nuevo.');
    }

    const { codigos, hashes } = TotpService.generarCodigosRecuperacion();

    await usuario.update({
      mfa_secret: TotpService.cifrarSecreto(secretoPendiente),
      mfa_pending_secret: null,
      mfa_enabled: true,
      mfa_recovery_codes: hashes,
      mfa_last_step: resultado.step,
    });

    await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'mfa_activado', exito: true });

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
exports.mfaDesactivar = async (req, res) => {
  try {
    const password = req.body?.password;
    const code = texto(req.body?.code);
    if (!password || !code) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Confirma tu contraseña e ingresa un código.');
    }

    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await usuario.validarPassword(password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (!usuario.mfa_enabled || !usuario.mfa_secret) {
      return respuestaError(res, 400, 'MFA_NO_ACTIVO', 'La verificación en dos pasos no está activa.');
    }

    const resultado = verificarSegundoFactor(usuario, code);
    if (!resultado.ok) {
      return respuestaError(res, 400, 'MFA_INVALIDO', 'Código de verificación inválido.');
    }

    await usuario.update({
      mfa_enabled: false,
      mfa_secret: null,
      mfa_pending_secret: null,
      mfa_recovery_codes: null,
      mfa_last_step: null,
    });

    await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'mfa_desactivado', exito: true });

    return res.json({ status: 'success', message: 'Verificación en dos pasos desactivada.' });
  } catch (error) {
    console.error('[auth] mfaDesactivar:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/perfil
exports.perfil = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    return res.json({
      status: 'success',
      data: {
        ...SessionService.serializarUsuario(usuario),
        sesion: req.sesion ? {
          creada_at: req.sesion.creada_at,
          expira_at: req.sesion.expira_at,
          via: req.authVia,
        } : null,
      },
    });
  } catch (error) {
    console.error('[auth] perfil:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error al obtener perfil');
  }
};

// PUT /auth/perfil
exports.actualizarPerfil = async (req, res) => {
  try {
    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    const cambios = {};
    if (req.body?.nombre !== undefined) cambios.nombre = texto(req.body.nombre);
    if (req.body?.apellido !== undefined) cambios.apellido = texto(req.body.apellido);
    if (req.body?.telefono !== undefined) cambios.telefono = texto(req.body.telefono);

    if (Object.values(cambios).some((valor) => !valor)) {
      return respuestaError(res, 400, 'DATOS_INVALIDOS', 'Nombre, apellido y teléfono no pueden estar vacíos.');
    }

    await usuario.update(cambios);

    return res.json({ status: 'success', data: SessionService.serializarUsuario(usuario) });
  } catch (error) {
    console.error('[auth] actualizarPerfil:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error al actualizar perfil');
  }
};

// POST /auth/cambiar-password
exports.cambiarPassword = async (req, res) => {
  try {
    const actual = req.body?.password_actual;
    const nueva = req.body?.password_nueva;

    if (!actual || !nueva) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Ingresa tu contraseña actual y la nueva.');
    }

    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await usuario.validarPassword(actual))) {
      await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'cambio_password_rechazado', exito: false });
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña actual no es correcta.');
    }

    const politica = await validarPassword(nueva, { email: usuario.email, nombre: usuario.nombre });
    if (!politica.ok) {
      return respuestaError(res, 400, politica.codigo, politica.message);
    }

    if (await usuario.validarPassword(nueva)) {
      return respuestaError(res, 400, 'PASSWORD_REPETIDA', 'La nueva contraseña debe ser diferente a la actual.');
    }

    await usuario.update({ password: nueva, password_changed_at: new Date() });
    await SessionService.revocarTodasLasSesiones(usuario.id_usuario, 'password_cambiada', req.sesionId);
    await registrarEvento({ req, id_usuario: usuario.id_usuario, email: usuario.email, tipo: 'password_cambiada', exito: true });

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
exports.cambiarEmail = async (req, res) => {
  try {
    const password = req.body?.password;
    const email = normalizarEmail(req.body?.email);

    if (!password || !email) {
      return respuestaError(res, 400, 'DATOS_REQUERIDOS', 'Confirma tu contraseña e ingresa el nuevo correo.');
    }
    if (!EMAIL_RE.test(email)) {
      return respuestaError(res, 400, 'EMAIL_INVALIDO', 'Ingresa un correo electrónico válido.');
    }

    const usuario = await Usuario.findByPk(req.usuario.id_usuario);
    if (!usuario) return respuestaError(res, 404, 'NO_ENCONTRADO', 'Usuario no encontrado');

    if (!(await usuario.validarPassword(password))) {
      return respuestaError(res, 401, 'PASSWORD_INCORRECTA', 'La contraseña no es correcta.');
    }

    if (email === normalizarEmail(usuario.email)) {
      return respuestaError(res, 400, 'EMAIL_SIN_CAMBIOS', 'El correo es el mismo que ya tienes registrado.');
    }

    const existe = await Usuario.findOne({ where: { email } });
    if (existe) {
      return respuestaError(res, 409, 'EMAIL_NO_DISPONIBLE', 'No se pudo actualizar el correo.');
    }

    await usuario.update({ pending_email: email });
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
      message: 'Enviamos un enlace de verificación a tu nuevo correo. Tu dirección actual permanecerá activa hasta confirmarlo.',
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
exports.listarSesiones = async (req, res) => {
  try {
    const sesiones = await Sesion.findAll({
      where: {
        id_usuario: req.usuario.id_usuario,
        revocada_at: null,
        expira_at: { [Op.gt]: new Date() },
      },
      order: [['creada_at', 'DESC']],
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
exports.revocarSesionPorId = async (req, res) => {
  try {
    if (!UUID_RE.test(String(req.params.id || ''))) {
      return respuestaError(res, 404, 'NO_ENCONTRADA', 'Sesión no encontrada.');
    }

    const sesion = await Sesion.findOne({
      where: { id_sesion: req.params.id, id_usuario: req.usuario.id_usuario },
    });

    if (!sesion) return respuestaError(res, 404, 'NO_ENCONTRADA', 'Sesión no encontrada.');

    await SessionService.revocarSesion(sesion, 'revocada_por_usuario');
    if (sesion.id_sesion === req.sesionId) SessionService.limpiarCookies(res);
    await registrarEvento({ req, id_usuario: req.usuario.id_usuario, tipo: 'sesion_revocada', exito: true });

    return res.json({ status: 'success', message: 'Sesión cerrada.' });
  } catch (error) {
    console.error('[auth] revocarSesionPorId:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// GET /auth/eventos
exports.eventos = async (req, res) => {
  try {
    const limite = Math.min(Math.max(parseInt(req.query.limit, 10) || 20, 1), 100);
    const eventos = await AuthEvento.findAll({
      where: { id_usuario: req.usuario.id_usuario },
      order: [['created_at', 'DESC']],
      limit: limite,
    });

    return res.json({ status: 'success', data: eventos });
  } catch (error) {
    console.error('[auth] eventos:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/logout
exports.logout = async (req, res) => {
  try {
    if (req.sesion) await SessionService.revocarSesion(req.sesion, 'logout');
    SessionService.limpiarCookies(res);
    await registrarEvento({ req, id_usuario: req.usuario?.id_usuario || null, tipo: 'logout', exito: true });
    return res.json({ status: 'success', message: 'Sesión cerrada.' });
  } catch (error) {
    console.error('[auth] logout:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};

// POST /auth/logout-todos
exports.logoutTodos = async (req, res) => {
  try {
    await SessionService.revocarTodasLasSesiones(req.usuario.id_usuario, 'logout_global');
    SessionService.limpiarCookies(res);
    await registrarEvento({ req, id_usuario: req.usuario.id_usuario, tipo: 'logout_global', exito: true });
    return res.json({ status: 'success', message: 'Cerramos todas tus sesiones.' });
  } catch (error) {
    console.error('[auth] logoutTodos:', error);
    return respuestaError(res, 500, 'ERROR_INTERNO', 'Error interno del servidor');
  }
};
