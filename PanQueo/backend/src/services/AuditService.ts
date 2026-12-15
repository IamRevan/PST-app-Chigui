import { Prisma } from '@prisma/client';
import { Request } from 'express';
import prisma from '../config/prisma';

export interface RequestLike {
  ip?: string;
  socket?: { remoteAddress?: string } | null;
  headers?: Record<string, string | string[] | undefined>;
}

export interface RegistrarEventoInput {
  req?: Request | RequestLike | null;
  id_usuario?: number | null;
  email?: string | null;
  tipo: string;
  exito?: boolean;
  detalle?: unknown;
}

export const ipDe = (req?: Request | RequestLike | null): string | null => {
  if (!req) return null;
  const ip = req.ip || req.socket?.remoteAddress || '';
  return String(ip).trim().slice(0, 64) || null;
};

export const userAgentDe = (req?: Request | RequestLike | null): string | null => {
  const raw = req?.headers?.['user-agent'];
  const header = Array.isArray(raw) ? raw[0] : raw;
  return String(header || '').slice(0, 255) || null;
};

/**
 * Registra un evento de autenticación para monitoreo. Nunca lanza: una falla
 * en la bitácora no debe tumbar el flujo de login.
 */
export const registrarEvento = async ({
  req,
  id_usuario = null,
  email = null,
  tipo,
  exito = true,
  detalle = null,
}: RegistrarEventoInput): Promise<void> => {
  try {
    await prisma.auth_eventos.create({
      data: {
        id_usuario,
        email: email ? String(email).slice(0, 255) : null,
        tipo,
        exito,
        ip: ipDe(req),
        user_agent: userAgentDe(req),
        detalle:
          detalle !== null && detalle !== undefined
            ? (detalle as Prisma.InputJsonValue)
            : undefined,
        created_at: new Date(),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(`[auth] No se pudo registrar el evento "${tipo}": ${message}`);
  }
};
