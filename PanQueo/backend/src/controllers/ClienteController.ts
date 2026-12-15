import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import prisma from '../config/prisma';

interface ClientePayload {
  nombre?: string;
  apellido?: string;
  cedula?: string;
  telefono?: string;
  direccion?: string | null;
}

const ALLOWED_FIELDS = ['nombre', 'apellido', 'cedula', 'telefono', 'direccion'] as const;
const MAX_PG_INT = 2147483647;

const ESTADO_ENTREGA_MAP: Record<string, string> = {
  Por_Preparar: 'Por Preparar',
  En_Cocina: 'En Cocina',
};

const pickClienteFields = (body: unknown): ClientePayload => {
  const out: ClientePayload = {};
  if (!body || typeof body !== 'object') return out;
  const source = body as Record<string, unknown>;
  for (const key of ALLOWED_FIELDS) {
    if (source[key] !== undefined) {
      out[key] = source[key] as never;
    }
  }
  return out;
};

const parseClienteId = (rawId: unknown): number | null => {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 && rawId <= MAX_PG_INT ? rawId : null;
  }
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT ? id : null;
};

const formatDateOnly = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  return String(value);
};

const toNumber = (value: unknown): number => {
  if (value === null || value === undefined) return 0;
  if (typeof value === 'number') return value;
  return Number(value);
};

const toNullableNumber = (value: unknown): number | null => {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') return value;
  return Number(value);
};

const mapEstadoEntrega = (estado: unknown): string => {
  if (typeof estado !== 'string') return String(estado ?? '');
  return ESTADO_ENTREGA_MAP[estado] ?? estado;
};

export const listar = async (req: Request, res: Response): Promise<void> => {
  try {
    const searchStr = typeof req.query?.search === 'string' ? req.query.search : '';
    const pageNum = Math.max(1, parseInt(String(req.query?.page ?? 1), 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(req.query?.limit ?? 20), 10) || 20));

    const where: Prisma.clientesWhereInput = searchStr
      ? {
          OR: [
            { nombre: { contains: searchStr, mode: 'insensitive' } },
            { apellido: { contains: searchStr, mode: 'insensitive' } },
            { cedula: { contains: searchStr, mode: 'insensitive' } },
            { telefono: { contains: searchStr, mode: 'insensitive' } },
          ],
        }
      : {};

    const [clientes, total] = await Promise.all([
      prisma.clientes.findMany({
        where,
        take: limitNum,
        skip: (pageNum - 1) * limitNum,
        orderBy: { nombre: 'asc' },
      }),
      prisma.clientes.count({ where }),
    ]);

    res.json({
      status: 'success',
      data: {
        clientes,
        total,
        pagina: pageNum,
        totalPaginas: Math.ceil(total / limitNum),
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar clientes' });
  }
};

export const obtener = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseClienteId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const cliente = await prisma.clientes.findUnique({
      where: { id_cliente: id },
    });
    if (!cliente) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    res.json({ status: 'success', data: cliente });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener cliente' });
  }
};

export const crear = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const nombre = body.nombre as string;
    const apellido = body.apellido as string;
    const cedula = body.cedula as string;
    const telefono = body.telefono as string;
    const direccion = body.direccion !== undefined ? (body.direccion as string | null) : undefined;

    const existe = cedula
      ? await prisma.clientes.findUnique({ where: { cedula: String(cedula) } })
      : null;
    if (existe) {
      res.status(400).json({ status: 'error', message: 'La cédula ya está registrada' });
      return;
    }

    const now = new Date();
    const cliente = await prisma.clientes.create({
      data: {
        nombre,
        apellido,
        cedula,
        telefono,
        direccion,
        created_at: now,
        updated_at: now,
      },
    });
    res.status(201).json({ status: 'success', data: cliente });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear cliente' });
  }
};

export const actualizar = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseClienteId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const existente = await prisma.clientes.findUnique({
      where: { id_cliente: id },
    });
    if (!existente) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const payload = pickClienteFields(req.body);
    const cliente = await prisma.clientes.update({
      where: { id_cliente: id },
      data: {
        ...payload,
        updated_at: new Date(),
      },
    });
    res.json({ status: 'success', data: cliente });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al actualizar cliente' });
  }
};

export const eliminar = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseClienteId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const existente = await prisma.clientes.findUnique({
      where: { id_cliente: id },
    });
    if (!existente) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const pedidosCount = await prisma.pedidos.count({
      where: { id_cliente: id },
    });
    if (pedidosCount > 0) {
      res.status(409).json({
        status: 'error',
        message: 'No se puede eliminar: el cliente tiene pedidos asociados.',
      });
      return;
    }

    await prisma.clientes.delete({
      where: { id_cliente: id },
    });
    res.json({ status: 'success', message: 'Cliente eliminado' });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al eliminar cliente' });
  }
};

export const historial = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseClienteId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const existente = await prisma.clientes.findUnique({
      where: { id_cliente: id },
    });
    if (!existente) {
      res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const pedidos = await prisma.pedidos.findMany({
      where: { id_cliente: id },
      include: {
        pedido_detalles: {
          include: {
            recetas: {
              select: { id_receta: true, nombre_receta: true },
            },
          },
        },
        recetas: {
          select: { id_receta: true, nombre_receta: true },
        },
      },
      orderBy: [{ fecha_pedido: 'desc' }, { id_pedido: 'desc' }],
    });

    const data = pedidos.map(({ pedido_detalles, recetas, ...rest }) => ({
      ...rest,
      fecha_pedido: formatDateOnly(rest.fecha_pedido),
      fecha_entrega: formatDateOnly(rest.fecha_entrega),
      costo_total: toNumber(rest.costo_total),
      monto_abonado: toNumber(rest.monto_abonado),
      estado_entrega: mapEstadoEntrega(rest.estado_entrega),
      DetallePedidos: (pedido_detalles || []).map(({ recetas: detReceta, ...det }) => ({
        ...det,
        cantidad: toNumber(det.cantidad),
        precio_unitario: toNullableNumber(det.precio_unitario),
        Receta: detReceta ?? null,
      })),
      Receta: recetas ?? null,
    }));

    res.json({ status: 'success', data });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener historial' });
  }
};
