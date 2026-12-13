const { Op } = require('sequelize');
const { sequelize, Usuario } = require('../models');
const { registrarEvento } = require('../services/AuditService');
const SessionService = require('../services/SessionService');

const ROLES_VALIDOS = ['admin', 'desarrollador', 'cocinero', 'vendedor'];

class ErrorControlado extends Error {
  constructor(status, code, message) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const conTransaccion = async (fn) => {
  if (sequelize && typeof sequelize.transaction === 'function') {
    return sequelize.transaction(fn);
  }
  return fn(null);
};

const opcionesLock = (t) => (t ? { transaction: t, lock: t.LOCK?.UPDATE } : {});

const serializarAdmin = (usuario) => ({
  id: usuario.id_usuario,
  nombre: usuario.nombre,
  apellido: usuario.apellido,
  email: usuario.email,
  telefono: usuario.telefono,
  rol: usuario.rol,
  activo: Boolean(usuario.activo),
  email_verificado: Boolean(usuario.email_verificado_at),
  mfa_habilitado: Boolean(usuario.mfa_enabled),
  creado_at: usuario.created_at,
});

const error = (res, status, codigo, message) => res.status(status).json({
  status: 'error',
  code: codigo,
  message,
});

const idDe = (valor) => {
  const n = parseInt(valor, 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const esUltimoAdmin = async (idExcluido = null, t = null) => {
  const where = { rol: 'admin', activo: true };
  if (idExcluido) where.id_usuario = { [Op.ne]: idExcluido };
  const adminsActivos = await Usuario.count({
    where,
    ...(t ? { transaction: t } : {}),
  });
  return adminsActivos === 0;
};

// GET /admin/usuarios — lista todos los usuarios.
exports.listarUsuarios = async (req, res) => {
  try {
    const usuarios = await Usuario.findAll({ order: [['id_usuario', 'ASC']] });
    return res.json({ status: 'success', data: usuarios.map(serializarAdmin) });
  } catch (err) {
    console.error('[admin] listarUsuarios:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al listar usuarios');
  }
};

// PATCH /admin/usuarios/:id/rol — asigna o quita un rol.
exports.cambiarRol = async (req, res) => {
  try {
    const id = idDe(req.params?.id);
    const rol = String(req.body?.rol || '').trim();

    if (!id) return error(res, 400, 'ID_INVALIDO', 'Identificador de usuario inválido.');
    if (!ROLES_VALIDOS.includes(rol)) {
      return error(res, 400, 'ROL_INVALIDO', `El rol debe ser uno de: ${ROLES_VALIDOS.join(', ')}.`);
    }

    const { objetivo, rolAnterior } = await conTransaccion(async (t) => {
      const usuario = await Usuario.findByPk(id, opcionesLock(t));
      if (!usuario) throw new ErrorControlado(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');

      if (usuario.id_usuario === req.usuario.id_usuario) {
        throw new ErrorControlado(400, 'ROL_PROPIO', 'No puedes cambiarte el rol a ti mismo.');
      }

      // Evita quedarse sin ningún administrador activo.
      if (usuario.rol === 'admin' && rol !== 'admin' && (await esUltimoAdmin(usuario.id_usuario, t))) {
        throw new ErrorControlado(409, 'ULTIMO_ADMIN', 'No puedes quitar el rol del último administrador activo.');
      }

      const anterior = usuario.rol;
      await usuario.update({ rol }, t ? { transaction: t } : undefined);
      return { objetivo: usuario, rolAnterior: anterior };
    });

    await registrarEvento({
      req,
      id_usuario: objetivo.id_usuario,
      email: objetivo.email,
      tipo: 'rol_cambiado',
      exito: true,
      detalle: { actor_id: req.usuario.id_usuario, de: rolAnterior, a: rol },
    });

    return res.json({ status: 'success', data: serializarAdmin(objetivo), message: `Rol actualizado a "${rol}".` });
  } catch (err) {
    if (err instanceof ErrorControlado) {
      return error(res, err.status, err.code, err.message);
    }
    console.error('[admin] cambiarRol:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al cambiar el rol');
  }
};

// PATCH /admin/usuarios/:id/estado — activa o desactiva una cuenta.
exports.cambiarEstado = async (req, res) => {
  try {
    const id = idDe(req.params?.id);
    const activo = req.body?.activo;

    if (!id) return error(res, 400, 'ID_INVALIDO', 'Identificador de usuario inválido.');
    if (typeof activo !== 'boolean') {
      return error(res, 400, 'ESTADO_INVALIDO', 'El campo "activo" debe ser true o false.');
    }

    const objetivo = await conTransaccion(async (t) => {
      const usuario = await Usuario.findByPk(id, opcionesLock(t));
      if (!usuario) throw new ErrorControlado(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');

      if (usuario.id_usuario === req.usuario.id_usuario) {
        throw new ErrorControlado(400, 'CUENTA_PROPIA', 'No puedes desactivar tu propia cuenta.');
      }

      if (usuario.rol === 'admin' && !activo && (await esUltimoAdmin(usuario.id_usuario, t))) {
        throw new ErrorControlado(409, 'ULTIMO_ADMIN', 'No puedes desactivar al último administrador activo.');
      }

      await usuario.update({ activo }, t ? { transaction: t } : undefined);
      if (!activo) {
        await SessionService.revocarTodasLasSesiones(
          usuario.id_usuario,
          'usuario_desactivado',
          null,
          t ? { transaction: t } : undefined
        );
      }
      return usuario;
    });

    await registrarEvento({
      req,
      id_usuario: objetivo.id_usuario,
      email: objetivo.email,
      tipo: activo ? 'usuario_activado' : 'usuario_desactivado',
      exito: true,
      detalle: { actor_id: req.usuario.id_usuario, activo },
    });

    return res.json({
      status: 'success',
      data: serializarAdmin(objetivo),
      message: activo ? 'Cuenta activada.' : 'Cuenta desactivada.',
    });
  } catch (err) {
    if (err instanceof ErrorControlado) {
      return error(res, err.status, err.code, err.message);
    }
    console.error('[admin] cambiarEstado:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al cambiar el estado');
  }
};
