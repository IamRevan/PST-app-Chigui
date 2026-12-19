import bcrypt from 'bcryptjs';
import type { Response } from 'express';
import { Prisma, type enum_usuarios_rol, type usuarios } from '@prisma/client';
import { usuarioCreateSchema } from '@panqueo/shared';
import prisma from '../config/prisma';
import { registrarEvento } from '../services/AuditService';
import * as PasswordPolicy from '../services/PasswordPolicy';
import * as SessionService from '../services/SessionService';
import type { AuthenticatedRequest } from '../types/api';

const BCRYPT_ROUNDS = 12;

const ROLES_VALIDOS: readonly enum_usuarios_rol[] = [
  'admin',
  'desarrollador',
  'cocinero',
  'vendedor',
];

class ErrorControlado extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const serializarAdmin = (usuario: usuarios) => ({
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

const error = (res: Response, status: number, codigo: string, message: string) =>
  res.status(status).json({
    status: 'error',
    code: codigo,
    message,
  });

const idDe = (valor: unknown): number | null => {
  const n = parseInt(String(valor ?? ''), 10);
  return Number.isInteger(n) && n > 0 ? n : null;
};

const esUltimoAdmin = async (
  idExcluido: number | null = null,
  tx?: Prisma.TransactionClient
): Promise<boolean> => {
  const client = tx ?? prisma;
  const adminsActivos = await client.usuarios.count({
    where: {
      rol: 'admin',
      activo: true,
      ...(idExcluido ? { id_usuario: { not: idExcluido } } : {}),
    },
  });
  return adminsActivos === 0;
};

// GET /admin/usuarios — lista todos los usuarios.
export const listarUsuarios = async (_req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const usuarios = await prisma.usuarios.findMany({ orderBy: { id_usuario: 'asc' } });
    return res.json({ status: 'success', data: usuarios.map(serializarAdmin) });
  } catch (err) {
    console.error('[admin] listarUsuarios:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al listar usuarios');
  }
};

// POST /admin/usuarios — crea una cuenta verificada desde administración.
export const crearUsuario = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const parsed = usuarioCreateSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return res.status(400).json({
        status: 'error',
        code: 'VALIDACION_ERROR',
        message: firstIssue?.message || 'Datos de usuario inválidos.',
        errors: parsed.error.issues.map((issue) => ({
          field: issue.path.length > 0 ? issue.path.map(String).join('.') : 'body',
          message: issue.message,
          code: issue.code,
          location: 'body',
        })),
      });
    }

    const { nombre, apellido, email, telefono, password, rol, activo } = parsed.data;

    const politica = await PasswordPolicy.validarPassword(password, { email, nombre });
    if (!politica.ok) {
      return error(
        res,
        400,
        politica.codigo || 'PASSWORD_INVALIDA',
        politica.message || 'La contraseña no cumple con la política de seguridad.'
      );
    }

    const existente = await prisma.usuarios.findUnique({ where: { email } });
    if (existente) {
      return error(
        res,
        409,
        'EMAIL_YA_REGISTRADO',
        'Ya existe una cuenta registrada con ese correo electrónico.'
      );
    }

    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    const now = new Date();
    const rolFinal: enum_usuarios_rol = (rol ?? 'vendedor') as enum_usuarios_rol;
    const activoFinal = activo ?? true;

    const usuario = await prisma.usuarios.create({
      data: {
        nombre,
        apellido,
        email,
        telefono,
        password: passwordHash,
        rol: rolFinal,
        activo: activoFinal,
        email_verificado_at: now,
        password_changed_at: now,
        created_at: now,
        updated_at: now,
      },
    });

    await registrarEvento({
      req,
      id_usuario: usuario.id_usuario,
      email: usuario.email,
      tipo: 'usuario_creado_admin',
      exito: true,
      detalle: {
        actor_id: req.usuario?.id_usuario ?? null,
        rol: usuario.rol,
        activo: usuario.activo,
      },
    });

    return res.status(201).json({
      status: 'success',
      message: 'Usuario creado correctamente.',
      data: { user: serializarAdmin(usuario) },
    });
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return error(
        res,
        409,
        'EMAIL_YA_REGISTRADO',
        'Ya existe una cuenta registrada con ese correo electrónico.'
      );
    }
    console.error('[admin] crearUsuario:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al crear usuario');
  }
};

// PATCH /admin/usuarios/:id/rol — asigna o quita un rol.
export const cambiarRol = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const id = idDe(req.params?.id);
    const rol = String(req.body?.rol || '').trim() as enum_usuarios_rol;

    if (!id) return error(res, 400, 'ID_INVALIDO', 'Identificador de usuario inválido.');
    if (!ROLES_VALIDOS.includes(rol)) {
      return error(res, 400, 'ROL_INVALIDO', `El rol debe ser uno de: ${ROLES_VALIDOS.join(', ')}.`);
    }

    const actorId = req.usuario!.id_usuario;

    const { objetivo, rolAnterior } = await prisma.$transaction(async (tx) => {
      const usuario = await tx.usuarios.findUnique({ where: { id_usuario: id } });
      if (!usuario) throw new ErrorControlado(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');

      if (usuario.id_usuario === actorId) {
        throw new ErrorControlado(400, 'ROL_PROPIO', 'No puedes cambiarte el rol a ti mismo.');
      }

      // Evita quedarse sin ningún administrador activo.
      if (usuario.rol === 'admin' && rol !== 'admin' && (await esUltimoAdmin(usuario.id_usuario, tx))) {
        throw new ErrorControlado(
          409,
          'ULTIMO_ADMIN',
          'No puedes quitar el rol del último administrador activo.'
        );
      }

      const anterior = usuario.rol;
      const actualizado = await tx.usuarios.update({
        where: { id_usuario: usuario.id_usuario },
        data: { rol, updated_at: new Date() },
      });
      return { objetivo: actualizado, rolAnterior: anterior };
    });

    await registrarEvento({
      req,
      id_usuario: objetivo.id_usuario,
      email: objetivo.email,
      tipo: 'rol_cambiado',
      exito: true,
      detalle: { actor_id: actorId, de: rolAnterior, a: rol },
    });

    return res.json({
      status: 'success',
      data: serializarAdmin(objetivo),
      message: `Rol actualizado a "${rol}".`,
    });
  } catch (err) {
    if (err instanceof ErrorControlado) {
      return error(res, err.status, err.code, err.message);
    }
    console.error('[admin] cambiarRol:', err);
    return error(res, 500, 'ERROR_INTERNO', 'Error al cambiar el rol');
  }
};

// PATCH /admin/usuarios/:id/estado — activa o desactiva una cuenta.
export const cambiarEstado = async (req: AuthenticatedRequest, res: Response): Promise<Response> => {
  try {
    const id = idDe(req.params?.id);
    const activo = req.body?.activo;

    if (!id) return error(res, 400, 'ID_INVALIDO', 'Identificador de usuario inválido.');
    if (typeof activo !== 'boolean') {
      return error(res, 400, 'ESTADO_INVALIDO', 'El campo "activo" debe ser true o false.');
    }

    const actorId = req.usuario!.id_usuario;

    const objetivo = await prisma.$transaction(async (tx) => {
      const usuario = await tx.usuarios.findUnique({ where: { id_usuario: id } });
      if (!usuario) throw new ErrorControlado(404, 'NO_ENCONTRADO', 'Usuario no encontrado.');

      if (usuario.id_usuario === actorId) {
        throw new ErrorControlado(400, 'CUENTA_PROPIA', 'No puedes desactivar tu propia cuenta.');
      }

      if (usuario.rol === 'admin' && !activo && (await esUltimoAdmin(usuario.id_usuario, tx))) {
        throw new ErrorControlado(
          409,
          'ULTIMO_ADMIN',
          'No puedes desactivar al último administrador activo.'
        );
      }

      const actualizado = await tx.usuarios.update({
        where: { id_usuario: usuario.id_usuario },
        data: { activo, updated_at: new Date() },
      });
      if (!activo) {
        await SessionService.revocarTodasLasSesiones(
          usuario.id_usuario,
          'usuario_desactivado',
          null,
          { transaction: tx }
        );
      }
      return actualizado;
    });

    await registrarEvento({
      req,
      id_usuario: objetivo.id_usuario,
      email: objetivo.email,
      tipo: activo ? 'usuario_activado' : 'usuario_desactivado',
      exito: true,
      detalle: { actor_id: actorId, activo },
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

export default { listarUsuarios, crearUsuario, cambiarRol, cambiarEstado };
