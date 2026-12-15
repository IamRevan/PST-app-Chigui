import crypto from 'crypto';
import jwt, { SignOptions } from 'jsonwebtoken';
import type { CookieOptions, Request, Response } from 'express';
import type { Prisma, sesiones, usuarios } from '@prisma/client';
import prisma from '../config/prisma';
import config from '../config/config';
import { hashToken } from './TokenService';
import { ipDe, userAgentDe, RequestLike } from './AuditService';

export interface UsuarioSerialized {
  id: number;
  nombre: string;
  apellido: string;
  email: string;
  telefono: string;
  rol: string;
  email_verificado: boolean;
  mfa_habilitado: boolean;
}

export interface CrearSesionParams {
  usuario: Pick<usuarios, 'id_usuario' | 'rol'>;
  req?: Request | RequestLike | null;
  res?: Response | null;
  via?: 'cookie' | 'bearer';
}

export interface RevocarTodasOpciones {
  transaction?: Prisma.TransactionClient | null;
  tx?: Prisma.TransactionClient | null;
}

type RequestWithGet = (Request | RequestLike) & {
  get?: (header: string) => string | undefined;
};

export const esClienteMovil = (req?: RequestWithGet | null): boolean =>
  String(req?.get?.('x-client-type') || '').toLowerCase() === 'mobile';

export const opcionesCookieSesion = (maxAgeMs?: number): CookieOptions => ({
  httpOnly: true,
  secure: config.auth.cookieSecure,
  sameSite: config.auth.cookieSameSite as CookieOptions['sameSite'],
  path: '/',
  ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
});

export const opcionesCookieCsrf = (maxAgeMs?: number): CookieOptions => ({
  httpOnly: false,
  secure: config.auth.cookieSecure,
  sameSite: config.auth.cookieSameSite as CookieOptions['sameSite'],
  path: '/',
  ...(maxAgeMs ? { maxAge: maxAgeMs } : {}),
});

export const limpiarCookies = (res?: Response | null): void => {
  if (!res?.clearCookie) return;
  res.clearCookie(config.auth.sessionCookieName, opcionesCookieSesion());
  res.clearCookie(config.auth.csrfCookieName, opcionesCookieCsrf());
};

/**
 * Crea una sesión revocable y emite el JWT correspondiente.
 * - Web: cookie httpOnly + cookie CSRF legible por JS (double submit).
 * - Móvil: token en el cuerpo de la respuesta (Bearer).
 */
export const crearSesion = async ({
  usuario,
  req,
  res,
  via = 'cookie',
}: CrearSesionParams): Promise<{
  token: string;
  csrfToken: string;
  sesionId: string;
  expira: Date;
}> => {
  const jti = crypto.randomUUID();
  const csrfToken = crypto.randomBytes(24).toString('base64url');
  const ttlMs = config.auth.sessionTtlHours * 60 * 60 * 1000;
  const ahora = new Date();
  const expira = new Date(ahora.getTime() + ttlMs);

  await prisma.sesiones.create({
    data: {
      id_sesion: jti,
      id_usuario: usuario.id_usuario,
      csrf_hash: hashToken(csrfToken),
      creada_at: ahora,
      expira_at: expira,
      ultima_actividad_at: ahora,
      ip: ipDe(req),
      user_agent: userAgentDe(req),
    },
  });

  const signOptions: SignOptions = {
    expiresIn: `${config.auth.sessionTtlHours}h` as SignOptions['expiresIn'],
  };

  const token = jwt.sign(
    {
      id: usuario.id_usuario,
      rol: usuario.rol,
      jti,
      scope: 'session',
    },
    config.jwt.secret,
    signOptions
  );

  if (via === 'cookie' && res?.cookie) {
    res.cookie(config.auth.sessionCookieName, token, opcionesCookieSesion(ttlMs));
    res.cookie(config.auth.csrfCookieName, csrfToken, opcionesCookieCsrf(ttlMs));
  }

  return { token, csrfToken, sesionId: jti, expira };
};

export const revocarSesion = async (
  sesion: Pick<sesiones, 'id_sesion' | 'revocada_at'> | null | undefined,
  motivo = 'logout'
): Promise<void> => {
  if (!sesion || sesion.revocada_at) return;
  await prisma.sesiones.update({
    where: { id_sesion: sesion.id_sesion },
    data: { revocada_at: new Date(), motivo_revocacion: motivo },
  });
};

export const revocarTodasLasSesiones = async (
  idUsuario: number,
  motivo = 'logout_global',
  exceptoId: string | null = null,
  opciones: RevocarTodasOpciones = {}
): Promise<void> => {
  const client = opciones.tx ?? opciones.transaction ?? prisma;
  const where: Prisma.sesionesWhereInput = {
    id_usuario: idUsuario,
    revocada_at: null,
    ...(exceptoId ? { id_sesion: { not: exceptoId } } : {}),
  };

  await client.sesiones.updateMany({
    where,
    data: { revocada_at: new Date(), motivo_revocacion: motivo },
  });
};

export const serializarUsuario = (
  usuario: Pick<
    usuarios,
    'id_usuario' | 'nombre' | 'apellido' | 'email' | 'telefono' | 'rol' | 'email_verificado_at' | 'mfa_enabled'
  > | null | undefined
): UsuarioSerialized | null => {
  if (!usuario) return null;
  return {
    id: usuario.id_usuario,
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
    email_verificado: Boolean(usuario.email_verificado_at),
    mfa_habilitado: Boolean(usuario.mfa_enabled),
  };
};

export default {
  esClienteMovil,
  opcionesCookieSesion,
  opcionesCookieCsrf,
  limpiarCookies,
  crearSesion,
  revocarSesion,
  revocarTodasLasSesiones,
  serializarUsuario,
};
