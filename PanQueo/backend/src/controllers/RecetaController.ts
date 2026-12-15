import { Request, Response } from 'express';
import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';

const AsistenteService = require('../services/AsistenteService');

const MAX_PG_INT = 2147483647;

interface IngredientePayload {
  id_ingrediente: number | string;
  cantidad_requerida: number | string;
}

interface RecetaFieldsPayload {
  nombre_receta?: string;
  instrucciones?: string | null;
  rendimiento?: string | null;
  precio_sugerido?: number | string | null;
}

const RECETA_INCLUDE = {
  receta_ingredientes: {
    include: {
      ingredientes: true,
    },
  },
} as const;

type RecetaConIngredientes = Prisma.recetasGetPayload<{
  include: typeof RECETA_INCLUDE;
}>;

const decimalToNumber = (val: unknown): number | null => {
  if (val === null || val === undefined) return null;
  if (typeof val === 'number') return Number.isFinite(val) ? val : null;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toNumber' in val &&
    typeof (val as { toNumber: unknown }).toNumber === 'function'
  ) {
    const n = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : null;
  }
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : null;
};

const parseRecetaId = (rawId: unknown): number | null => {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 && rawId <= MAX_PG_INT ? rawId : null;
  }
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT ? id : null;
};

const pickRecetaFields = (body: unknown): RecetaFieldsPayload => {
  const out: RecetaFieldsPayload = {};
  if (!body || typeof body !== 'object') return out;
  const source = body as Record<string, unknown>;

  if (source.nombre_receta !== undefined) {
    out.nombre_receta = source.nombre_receta as string;
  }
  if (source.instrucciones !== undefined) {
    out.instrucciones = source.instrucciones === null ? null : String(source.instrucciones);
  }
  if (source.rendimiento !== undefined) {
    out.rendimiento = source.rendimiento === null ? null : String(source.rendimiento);
  }
  if (source.precio_sugerido !== undefined) {
    out.precio_sugerido =
      source.precio_sugerido === '' ? null : (source.precio_sugerido as number | string | null);
  }
  return out;
};

const validarIngredientes = (ingredientes: IngredientePayload[]): string | null => {
  const vistos = new Set<number>();
  for (const ing of ingredientes) {
    const idIng = Number(ing?.id_ingrediente);
    const cant = parseFloat(String(ing?.cantidad_requerida));
    if (!Number.isInteger(idIng) || idIng <= 0) {
      return 'Cada ingrediente debe tener un id_ingrediente válido';
    }
    if (!Number.isFinite(cant) || cant <= 0) {
      return 'La cantidad requerida de cada ingrediente debe ser mayor a cero';
    }
    if (vistos.has(idIng)) {
      return 'No se pueden duplicar ingredientes en la misma receta';
    }
    vistos.add(idIng);
  }
  return null;
};

const serializarReceta = (receta: RecetaConIngredientes) => ({
  id_receta: receta.id_receta,
  nombre_receta: receta.nombre_receta,
  instrucciones: receta.instrucciones,
  rendimiento: receta.rendimiento,
  precio_sugerido: decimalToNumber(receta.precio_sugerido),
  created_at: receta.created_at,
  updated_at: receta.updated_at,
  RecetaIngredientes: (receta.receta_ingredientes ?? []).map((ri) => ({
    id_receta_ing: ri.id_receta_ing,
    id_receta: ri.id_receta,
    id_ingrediente: ri.id_ingrediente,
    cantidad_requerida: decimalToNumber(ri.cantidad_requerida) ?? 0,
    created_at: ri.created_at,
    updated_at: ri.updated_at,
    Ingrediente: ri.ingredientes
      ? {
          id_ingrediente: ri.ingredientes.id_ingrediente,
          nombre_ing: ri.ingredientes.nombre_ing,
          stock_minimo: decimalToNumber(ri.ingredientes.stock_minimo) ?? 0,
          unidad_medida: ri.ingredientes.unidad_medida,
          id_proveedor: ri.ingredientes.id_proveedor,
          categoria: ri.ingredientes.categoria,
          created_at: ri.ingredientes.created_at,
          updated_at: ri.ingredientes.updated_at,
        }
      : null,
  })),
});

export const listar = async (_req: Request, res: Response): Promise<void> => {
  try {
    const recetas = await prisma.recetas.findMany({
      include: RECETA_INCLUDE,
      orderBy: { nombre_receta: 'asc' },
    });
    res.json({ status: 'success', data: recetas.map(serializarReceta) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar recetas' });
  }
};

export const obtener = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseRecetaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    const receta = await prisma.recetas.findUnique({
      where: { id_receta: id },
      include: RECETA_INCLUDE,
    });
    if (!receta) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    res.json({ status: 'success', data: serializarReceta(receta) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener receta' });
  }
};

export const crear = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const ingredientes = body.ingredientes as IngredientePayload[] | undefined;
    const data = pickRecetaFields(body);

    if (!data.nombre_receta || !String(data.nombre_receta).trim()) {
      res.status(400).json({ status: 'error', message: 'El nombre de la receta es requerido' });
      return;
    }

    if (Array.isArray(ingredientes) && ingredientes.length > 0) {
      const errMsg = validarIngredientes(ingredientes);
      if (errMsg) {
        res.status(400).json({ status: 'error', message: errMsg });
        return;
      }
    }

    const recetaCompleta = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const receta = await tx.recetas.create({
        data: {
          ...data,
          nombre_receta: String(data.nombre_receta),
          created_at: now,
          updated_at: now,
        },
      });

      if (Array.isArray(ingredientes) && ingredientes.length > 0) {
        await tx.receta_ingredientes.createMany({
          data: ingredientes.map((ing) => ({
            id_receta: receta.id_receta,
            id_ingrediente: Number(ing.id_ingrediente),
            cantidad_requerida: parseFloat(String(ing.cantidad_requerida)),
            created_at: now,
            updated_at: now,
          })),
        });
      }

      return tx.recetas.findUnique({
        where: { id_receta: receta.id_receta },
        include: RECETA_INCLUDE,
      });
    });

    if (!recetaCompleta) {
      res.status(500).json({ status: 'error', message: 'Error al crear receta' });
      return;
    }

    res.status(201).json({ status: 'success', data: serializarReceta(recetaCompleta) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear receta' });
  }
};

export const simularCosto = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseRecetaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    const receta = await prisma.recetas.findUnique({
      where: { id_receta: id },
    });
    if (!receta) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    const resultado = await AsistenteService.sugerirPrecios(id);
    res.json({ status: 'success', data: resultado });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al simular costos' });
  }
};

type ActualizarResultado =
  | { kind: 'not_found' }
  | { kind: 'bad_request'; message: string }
  | { kind: 'ok'; receta: RecetaConIngredientes };

export const actualizar = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseRecetaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const ingredientes = body.ingredientes as IngredientePayload[] | undefined;
    const data = pickRecetaFields(body);

    const resultado = await prisma.$transaction<ActualizarResultado>(async (tx) => {
      const existente = await tx.recetas.findUnique({
        where: { id_receta: id },
      });
      if (!existente) {
        return { kind: 'not_found' };
      }

      if (Array.isArray(ingredientes) && ingredientes.length > 0) {
        const errMsg = validarIngredientes(ingredientes);
        if (errMsg) {
          return { kind: 'bad_request', message: errMsg };
        }
      }

      const now = new Date();
      await tx.recetas.update({
        where: { id_receta: id },
        data: {
          ...data,
          updated_at: now,
        },
      });

      if (Array.isArray(ingredientes)) {
        await tx.receta_ingredientes.deleteMany({
          where: { id_receta: id },
        });
        if (ingredientes.length > 0) {
          await tx.receta_ingredientes.createMany({
            data: ingredientes.map((ing) => ({
              id_receta: id,
              id_ingrediente: Number(ing.id_ingrediente),
              cantidad_requerida: parseFloat(String(ing.cantidad_requerida)),
              created_at: now,
              updated_at: now,
            })),
          });
        }
      }

      const recetaCompleta = await tx.recetas.findUnique({
        where: { id_receta: id },
        include: RECETA_INCLUDE,
      });

      if (!recetaCompleta) {
        return { kind: 'not_found' };
      }

      return { kind: 'ok', receta: recetaCompleta };
    });

    if (resultado.kind === 'not_found') {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }
    if (resultado.kind === 'bad_request') {
      res.status(400).json({ status: 'error', message: resultado.message });
      return;
    }

    res.json({ status: 'success', data: serializarReceta(resultado.receta) });
  } catch (error) {
    console.error('Error actualizar receta:', error);
    res.status(500).json({ status: 'error', message: 'Error al actualizar receta' });
  }
};

export const verificarStock = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseRecetaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
      return;
    }

    const FIFOService = require('../services/FIFOService');
    const resultado = await FIFOService.verificarStockSuficiente(id);
    res.json({ status: 'success', data: resultado });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al verificar stock' });
  }
};

type EliminarResultado = { kind: 'not_found' } | { kind: 'conflict' } | { kind: 'ok' };

// DELETE /recetas/:id — elimina un producto si no está asociado a pedidos (multi-receta o legacy).
export const eliminar = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseRecetaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Producto no encontrado' });
      return;
    }

    const resultado = await prisma.$transaction<EliminarResultado>(async (tx) => {
      const receta = await tx.recetas.findUnique({
        where: { id_receta: id },
      });
      if (!receta) {
        return { kind: 'not_found' };
      }

      const [usadaEnDetalles, usadaEnPedidosLegacy] = await Promise.all([
        tx.pedido_detalles.count({ where: { id_receta: id } }),
        tx.pedidos.count({ where: { id_receta: id } }),
      ]);

      if (usadaEnDetalles > 0 || usadaEnPedidosLegacy > 0) {
        return { kind: 'conflict' };
      }

      await tx.receta_ingredientes.deleteMany({ where: { id_receta: id } });
      await tx.recetas.delete({ where: { id_receta: id } });

      return { kind: 'ok' };
    });

    if (resultado.kind === 'not_found') {
      res.status(404).json({ status: 'error', message: 'Producto no encontrado' });
      return;
    }
    if (resultado.kind === 'conflict') {
      res.status(409).json({
        status: 'error',
        message: 'No se puede eliminar: este producto está asociado a pedidos.',
      });
      return;
    }

    res.json({ status: 'success', message: 'Producto eliminado' });
  } catch (error) {
    console.error('Error eliminar receta:', error);
    res.status(500).json({ status: 'error', message: 'Error al eliminar el producto' });
  }
};
