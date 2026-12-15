import { Request, Response } from 'express';
import prisma from '../config/prisma';

interface ProveedorPayload {
  nombre?: string;
  contacto?: string | null;
  telefono?: string | null;
  direccion?: string | null;
}

const ALLOWED_FIELDS = ['nombre', 'contacto', 'telefono', 'direccion'] as const;
const MAX_PG_INT = 2147483647;

const pickProveedorFields = (body: unknown): ProveedorPayload => {
  const out: ProveedorPayload = {};
  if (!body || typeof body !== 'object') return out;
  const source = body as Record<string, unknown>;
  for (const key of ALLOWED_FIELDS) {
    if (source[key] !== undefined) {
      out[key] = source[key] as never;
    }
  }
  return out;
};

const parseProveedorId = (rawId: unknown): number | null => {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 && rawId <= MAX_PG_INT ? rawId : null;
  }
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT ? id : null;
};

export const listar = async (_req: Request, res: Response): Promise<void> => {
  try {
    const proveedores = await prisma.proveedores.findMany({
      orderBy: { nombre: 'asc' },
    });
    res.json({ status: 'success', data: proveedores });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar proveedores' });
  }
};

export const obtener = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseProveedorId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Proveedor no encontrado' });
      return;
    }

    const proveedor = await prisma.proveedores.findUnique({
      where: { id_proveedor: id },
    });
    if (!proveedor) {
      res.status(404).json({ status: 'error', message: 'Proveedor no encontrado' });
      return;
    }

    res.json({ status: 'success', data: proveedor });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener proveedor' });
  }
};

export const crear = async (req: Request, res: Response): Promise<void> => {
  try {
    const payload = pickProveedorFields(req.body);
    const nombre =
      payload.nombre !== undefined && payload.nombre !== null ? String(payload.nombre) : '';
    if (!nombre.trim()) {
      res.status(400).json({ status: 'error', message: 'El nombre del proveedor es requerido' });
      return;
    }

    const now = new Date();
    const proveedor = await prisma.proveedores.create({
      data: {
        ...payload,
        nombre,
        created_at: now,
        updated_at: now,
      },
    });
    res.status(201).json({ status: 'success', data: proveedor });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear proveedor' });
  }
};

export const actualizar = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseProveedorId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Proveedor no encontrado' });
      return;
    }

    const existente = await prisma.proveedores.findUnique({
      where: { id_proveedor: id },
    });
    if (!existente) {
      res.status(404).json({ status: 'error', message: 'Proveedor no encontrado' });
      return;
    }

    const payload = pickProveedorFields(req.body);
    const proveedor = await prisma.proveedores.update({
      where: { id_proveedor: id },
      data: {
        ...payload,
        updated_at: new Date(),
      },
    });
    res.json({ status: 'success', data: proveedor });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al actualizar proveedor' });
  }
};
