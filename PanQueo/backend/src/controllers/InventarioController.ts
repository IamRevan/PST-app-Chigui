import { Prisma, enum_lotes_moneda } from '@prisma/client';
import { Request, Response } from 'express';
import prisma from '../config/prisma';
import { getAlertasVencimiento, getStockBajo } from '../services/AlertasService';
import { AuthenticatedRequest } from '../types/api';

const MAX_PG_INT = 2147483647;
const MONEDAS_VALIDAS = new Set<string>(['Bs', 'USD']);

type RequestWithUser = AuthenticatedRequest & {
  user?: { id?: number };
};

interface IngredienteFields {
  nombre_ing?: string;
  stock_minimo?: number;
  unidad_medida?: string;
  id_proveedor?: number | null;
  categoria?: string | null;
}

interface IngredienteSerializable {
  id_ingrediente: number;
  nombre_ing: string;
  stock_minimo: unknown;
  unidad_medida: string;
  id_proveedor: number | null;
  categoria: string | null;
  created_at: Date;
  updated_at: Date;
}

interface LoteSerializable {
  id_lote: number;
  id_ingrediente: number;
  cantidad_actual: unknown;
  cantidad_inicial: unknown;
  fecha_ingreso: Date | string;
  fecha_venc: Date | string;
  precio_compra_unitario: unknown;
  moneda: enum_lotes_moneda | string;
  created_at: Date;
  updated_at: Date;
}

const hoyVET = (fecha: Date = new Date()): string => {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const mapa = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return `${mapa.year}-${mapa.month}-${mapa.day}`;
};

const redondear2 = (n: number): number => Math.round(n * 100) / 100;

const toDateOnly = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

const formatDateOnly = (valor: Date | string | null | undefined): string | null => {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  }
  const str = String(valor).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(str)) return str.slice(0, 10);
  const parsed = new Date(str);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
};

const normalizarFechaISO = (valor: unknown): string | null => {
  if (!valor) return null;
  const str = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : str;
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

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
  const parsed = parseFloat(String(val));
  return Number.isFinite(parsed) ? parsed : null;
};

const parseId = (rawId: unknown): number | null => {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 && rawId <= MAX_PG_INT ? rawId : null;
  }
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT ? id : null;
};

const pickIngredienteFields = (body: unknown): Record<string, unknown> => {
  const out: Record<string, unknown> = {};
  if (!body || typeof body !== 'object') return out;
  const source = body as Record<string, unknown>;
  for (const k of ['nombre_ing', 'stock_minimo', 'unidad_medida', 'id_proveedor', 'categoria']) {
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out;
};

const parseIngredientePayload = (
  raw: Record<string, unknown>,
): { ok: true; data: IngredienteFields } | { ok: false; message: string } => {
  const data: IngredienteFields = {};
  if (raw.nombre_ing !== undefined) data.nombre_ing = String(raw.nombre_ing);
  if (raw.unidad_medida !== undefined) data.unidad_medida = String(raw.unidad_medida);
  if (raw.categoria !== undefined) {
    data.categoria = raw.categoria === null ? null : String(raw.categoria);
  }
  if (raw.id_proveedor !== undefined) {
    data.id_proveedor =
      raw.id_proveedor === null || raw.id_proveedor === '' ? null : Number(raw.id_proveedor);
  }
  if (raw.stock_minimo != null) {
    const min = parseFloat(String(raw.stock_minimo));
    if (!Number.isFinite(min) || min < 0) {
      return { ok: false, message: 'El stock mínimo debe ser mayor o igual a cero' };
    }
    data.stock_minimo = min;
  }
  return { ok: true, data };
};

const serializarIngrediente = (ing: IngredienteSerializable) => ({
  id_ingrediente: ing.id_ingrediente,
  nombre_ing: ing.nombre_ing,
  stock_minimo: decimalToNumber(ing.stock_minimo) ?? 0,
  unidad_medida: ing.unidad_medida,
  id_proveedor: ing.id_proveedor ?? null,
  categoria: ing.categoria ?? null,
  created_at: ing.created_at,
  updated_at: ing.updated_at,
});

const serializarLote = (lote: LoteSerializable) => ({
  id_lote: lote.id_lote,
  id_ingrediente: lote.id_ingrediente,
  cantidad_actual: decimalToNumber(lote.cantidad_actual) ?? 0,
  cantidad_inicial: decimalToNumber(lote.cantidad_inicial) ?? 0,
  fecha_ingreso: formatDateOnly(lote.fecha_ingreso),
  fecha_venc: formatDateOnly(lote.fecha_venc),
  precio_compra_unitario: decimalToNumber(lote.precio_compra_unitario),
  moneda: lote.moneda,
  created_at: lote.created_at,
  updated_at: lote.updated_at,
});

export const listarIngredientes = async (req: Request, res: Response): Promise<void> => {
  try {
    const categoria =
      typeof req.query?.categoria === 'string' && req.query.categoria
        ? req.query.categoria
        : undefined;
    const search =
      typeof req.query?.search === 'string' && req.query.search ? req.query.search : undefined;

    const where: Prisma.ingredientesWhereInput = {};
    if (categoria) where.categoria = categoria;
    if (search) {
      where.nombre_ing = { contains: search, mode: 'insensitive' };
    }

    const hoyDate = toDateOnly(hoyVET());

    const [ingredientes, agregadosUtiles, agregadosVencidos] = await Promise.all([
      prisma.ingredientes.findMany({
        where,
        orderBy: { nombre_ing: 'asc' },
      }),
      prisma.lotes_ingredientes.groupBy({
        by: ['id_ingrediente'],
        where: {
          cantidad_actual: { gt: 0 },
          fecha_venc: { gte: hoyDate },
        },
        _sum: { cantidad_actual: true },
      }),
      prisma.lotes_ingredientes.groupBy({
        by: ['id_ingrediente'],
        where: {
          cantidad_actual: { gt: 0 },
          fecha_venc: { lt: hoyDate },
        },
        _sum: { cantidad_actual: true },
      }),
    ]);

    const stockMap = new Map<number, number>(
      agregadosUtiles.map((a) => [
        Number(a.id_ingrediente),
        redondear2(decimalToNumber(a._sum?.cantidad_actual) ?? 0),
      ]),
    );
    const vencidoMap = new Map<number, number>(
      agregadosVencidos.map((a) => [
        Number(a.id_ingrediente),
        redondear2(decimalToNumber(a._sum?.cantidad_actual) ?? 0),
      ]),
    );

    const data = ingredientes.map((i) => ({
      ...serializarIngrediente(i),
      stock_actual: stockMap.get(Number(i.id_ingrediente)) || 0,
      stock_vencido: vencidoMap.get(Number(i.id_ingrediente)) || 0,
    }));

    res.json({ status: 'success', data });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar ingredientes' });
  }
};

export const obtenerIngrediente = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
      return;
    }

    const ingrediente = await prisma.ingredientes.findUnique({
      where: { id_ingrediente: id },
      include: {
        lotes_ingredientes: {
          orderBy: { fecha_venc: 'asc' },
        },
      },
    });

    if (!ingrediente) {
      res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
      return;
    }

    const hoy = hoyVET();
    const lotes = (ingrediente.lotes_ingredientes ?? []).map(serializarLote);

    const stock_actual = redondear2(
      lotes
        .filter((l) => l.cantidad_actual > 0 && (l.fecha_venc ?? '') >= hoy)
        .reduce((sum, l) => sum + l.cantidad_actual, 0),
    );
    const stock_vencido = redondear2(
      lotes
        .filter((l) => l.cantidad_actual > 0 && (l.fecha_venc ?? '') < hoy)
        .reduce((sum, l) => sum + l.cantidad_actual, 0),
    );

    res.json({
      status: 'success',
      data: {
        ...serializarIngrediente(ingrediente),
        LoteIngredientes: lotes,
        stock_actual,
        stock_vencido,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener ingrediente' });
  }
};

export const crearIngrediente = async (req: Request, res: Response): Promise<void> => {
  try {
    const raw = pickIngredienteFields(req.body);
    if (!raw.nombre_ing || !String(raw.nombre_ing).trim()) {
      res.status(400).json({ status: 'error', message: 'El nombre del ingrediente es requerido' });
      return;
    }
    if (!raw.unidad_medida || !String(raw.unidad_medida).trim()) {
      res.status(400).json({ status: 'error', message: 'La unidad de medida es requerida' });
      return;
    }

    const parsed = parseIngredientePayload(raw);
    if (!parsed.ok) {
      res.status(400).json({ status: 'error', message: parsed.message });
      return;
    }

    const now = new Date();
    const ingrediente = await prisma.ingredientes.create({
      data: {
        ...parsed.data,
        nombre_ing: parsed.data.nombre_ing!,
        unidad_medida: parsed.data.unidad_medida!,
        created_at: now,
        updated_at: now,
      },
    });

    res.status(201).json({ status: 'success', data: serializarIngrediente(ingrediente) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear ingrediente' });
  }
};

export const listarLotes = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawId = req.query?.id_ingrediente;
    const where: Prisma.lotes_ingredientesWhereInput = {};
    if (rawId !== undefined && rawId !== '') {
      const idIng = parseId(rawId);
      if (idIng === null) {
        res.json({ status: 'success', data: [] });
        return;
      }
      where.id_ingrediente = idIng;
    }

    const lotes = await prisma.lotes_ingredientes.findMany({
      where,
      include: { ingredientes: true },
      orderBy: { fecha_venc: 'asc' },
    });

    const data = lotes.map((lote) => ({
      ...serializarLote(lote),
      Ingrediente: lote.ingredientes ? serializarIngrediente(lote.ingredientes) : null,
    }));

    res.json({ status: 'success', data });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar lotes' });
  }
};

export const crearLote = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const {
      id_ingrediente,
      cantidad_actual,
      fecha_ingreso,
      fecha_venc,
      precio_compra_unitario,
      moneda,
    } = body;

    const cantidadNum = parseFloat(String(cantidad_actual));
    if (!Number.isFinite(cantidadNum) || cantidadNum <= 0) {
      res.status(400).json({
        status: 'error',
        message: 'La cantidad inicial del lote debe ser mayor a cero',
      });
      return;
    }

    const fechaIngresoISO = normalizarFechaISO(fecha_ingreso);
    const fechaVencISO = normalizarFechaISO(fecha_venc);
    if (!fechaIngresoISO || !fechaVencISO) {
      res.status(400).json({
        status: 'error',
        message: 'Las fechas de ingreso y vencimiento son requeridas y deben ser válidas',
      });
      return;
    }

    if (fechaVencISO < fechaIngresoISO) {
      res.status(400).json({
        status: 'error',
        message: 'La fecha de vencimiento debe ser posterior a la fecha de ingreso',
      });
      return;
    }

    if (moneda !== undefined && !MONEDAS_VALIDAS.has(String(moneda))) {
      res.status(400).json({
        status: 'error',
        message: 'Moneda inválida (use Bs o USD)',
      });
      return;
    }

    let precioFinal: number | null | undefined;
    if (precio_compra_unitario != null) {
      const precio = parseFloat(String(precio_compra_unitario));
      if (!Number.isFinite(precio) || precio < 0) {
        res.status(400).json({
          status: 'error',
          message: 'El precio de compra unitario debe ser mayor o igual a cero',
        });
        return;
      }
      precioFinal = precio;
    } else if (precio_compra_unitario === null) {
      precioFinal = null;
    }

    const now = new Date();
    const lote = await prisma.lotes_ingredientes.create({
      data: {
        id_ingrediente: Number(id_ingrediente),
        cantidad_actual: cantidadNum,
        cantidad_inicial: cantidadNum,
        fecha_ingreso: toDateOnly(fechaIngresoISO),
        fecha_venc: toDateOnly(fechaVencISO),
        ...(precioFinal !== undefined ? { precio_compra_unitario: precioFinal } : {}),
        ...(moneda !== undefined ? { moneda: moneda as enum_lotes_moneda } : {}),
        created_at: now,
        updated_at: now,
      },
    });

    res.status(201).json({ status: 'success', data: serializarLote(lote) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear lote' });
  }
};

type AjusteResultado =
  | { kind: 'not_found' }
  | { kind: 'bad_request'; message: string }
  | {
      kind: 'ok';
      lote: LoteSerializable;
      anomalia: { tipo: 'AJUSTE_SIGNIFICATIVO'; mensaje: string } | null;
    };

export const ajustarInventario = async (req: Request, res: Response): Promise<void> => {
  try {
    const reqWithUser = req as RequestWithUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const { id_lote, nueva_cantidad, motivo } = body;
    const nuevaCantidadNum = parseFloat(String(nueva_cantidad));

    if (!Number.isFinite(nuevaCantidadNum) || nuevaCantidadNum < 0) {
      res.status(400).json({
        status: 'error',
        message: 'La nueva cantidad debe ser un número mayor o igual a cero',
      });
      return;
    }

    const loteId = parseId(id_lote);
    if (loteId === null) {
      res.status(404).json({ status: 'error', message: 'Lote no encontrado' });
      return;
    }

    const usuarioId = reqWithUser.usuario?.id_usuario ?? reqWithUser.user?.id ?? null;

    const resultado = await prisma.$transaction<AjusteResultado>(async (tx) => {
      const lote = await tx.lotes_ingredientes.findUnique({
        where: { id_lote: loteId },
      });
      if (!lote) {
        return { kind: 'not_found' };
      }

      const cantidadInicial = decimalToNumber(lote.cantidad_inicial) ?? 0;
      if (nuevaCantidadNum > cantidadInicial) {
        return {
          kind: 'bad_request',
          message: 'La nueva cantidad no puede superar la cantidad inicial del lote',
        };
      }

      const cantidadAnterior = decimalToNumber(lote.cantidad_actual) ?? 0;
      const delta = redondear2(nuevaCantidadNum - cantidadAnterior);
      const diferencia = Math.abs(cantidadAnterior - nuevaCantidadNum);
      const porcentajeDiferencia = cantidadInicial > 0 ? (diferencia / cantidadInicial) * 100 : 0;

      const now = new Date();
      const loteActualizado = await tx.lotes_ingredientes.update({
        where: { id_lote: loteId },
        data: {
          cantidad_actual: nuevaCantidadNum,
          updated_at: now,
        },
      });

      await tx.movimientos_inventario.create({
        data: {
          id_ingrediente: lote.id_ingrediente,
          id_lote: lote.id_lote,
          id_pedido: null,
          tipo: 'ajuste',
          cantidad_delta: delta,
          stock_resultante: nuevaCantidadNum,
          motivo: motivo != null && String(motivo).trim() ? String(motivo).trim() : null,
          usuario_id: usuarioId,
          created_at: now,
          updated_at: now,
        },
      });

      return {
        kind: 'ok',
        lote: loteActualizado,
        anomalia:
          porcentajeDiferencia > 20
            ? {
                tipo: 'AJUSTE_SIGNIFICATIVO',
                mensaje: `Ajuste de ${diferencia.toFixed(2)} unidades (${porcentajeDiferencia.toFixed(1)}% del total)`,
              }
            : null,
      };
    });

    if (resultado.kind === 'not_found') {
      res.status(404).json({ status: 'error', message: 'Lote no encontrado' });
      return;
    }
    if (resultado.kind === 'bad_request') {
      res.status(400).json({ status: 'error', message: resultado.message });
      return;
    }

    res.json({
      status: 'success',
      data: {
        lote: serializarLote(resultado.lote),
        anomalia: resultado.anomalia,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al ajustar inventario' });
  }
};

export const actualizarIngrediente = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
      return;
    }

    const existente = await prisma.ingredientes.findUnique({
      where: { id_ingrediente: id },
    });
    if (!existente) {
      res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
      return;
    }

    const parsed = parseIngredientePayload(pickIngredienteFields(req.body));
    if (!parsed.ok) {
      res.status(400).json({ status: 'error', message: parsed.message });
      return;
    }

    const ingrediente = await prisma.ingredientes.update({
      where: { id_ingrediente: id },
      data: {
        ...parsed.data,
        updated_at: new Date(),
      },
    });

    res.json({ status: 'success', data: serializarIngrediente(ingrediente) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al actualizar ingrediente' });
  }
};

export const alertas = async (_req: Request, res: Response): Promise<void> => {
  try {
    const alertasVencimiento = await getAlertasVencimiento();
    const stockBajo = await getStockBajo();

    res.json({
      status: 'success',
      data: {
        proximosAVencer: alertasVencimiento,
        stockBajo,
        totalAlertas: alertasVencimiento.length + stockBajo.length,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener alertas' });
  }
};

const buildPagination = (page: number, limit: number, total: number) => {
  const totalPages = total === 0 ? 0 : Math.ceil(total / limit);
  return {
    page,
    limit,
    total,
    totalPages,
    hasMore: page < totalPages,
  };
};

const parseFechaRango = (valor: unknown, finDelDia: boolean): Date | null => {
  if (valor === undefined || valor === null) return null;
  const str = String(valor).trim();
  if (!str) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const suffix = finDelDia ? 'T23:59:59.999Z' : 'T00:00:00.000Z';
    const d = new Date(`${str}${suffix}`);
    return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== str ? null : d;
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d;
};

export const listarMovimientos = async (req: Request, res: Response): Promise<void> => {
  try {
    const rawId = req.query?.id_ingrediente;
    const rawTipo = req.query?.tipo;
    const rawFechaDesde = req.query?.fecha_desde;
    const rawFechaHasta = req.query?.fecha_hasta;

    const pageNum = Math.max(1, parseInt(String(req.query?.page ?? 1), 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(req.query?.limit ?? 20), 10) || 20));

    const where: Prisma.movimientos_inventarioWhereInput = {};
    if (rawId !== undefined && String(rawId).trim() !== '') {
      const idIng = parseId(String(rawId).trim());
      if (idIng === null) {
        const pagination = buildPagination(pageNum, limitNum, 0);
        res.json({ status: 'success', data: { movimientos: [], pagination }, pagination });
        return;
      }
      where.id_ingrediente = idIng;
    }

    if (rawTipo !== undefined && String(rawTipo).trim() !== '') {
      where.tipo = String(rawTipo).trim();
    }

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (rawFechaDesde !== undefined && String(rawFechaDesde).trim() !== '') {
      const desde = parseFechaRango(rawFechaDesde, false);
      if (!desde) {
        res.status(400).json({
          status: 'error',
          code: 'FECHA_INVALIDA',
          message: 'El parámetro fecha_desde debe tener formato válido (YYYY-MM-DD)',
        });
        return;
      }
      createdAtFilter.gte = desde;
    }
    if (rawFechaHasta !== undefined && String(rawFechaHasta).trim() !== '') {
      const hasta = parseFechaRango(rawFechaHasta, true);
      if (!hasta) {
        res.status(400).json({
          status: 'error',
          code: 'FECHA_INVALIDA',
          message: 'El parámetro fecha_hasta debe tener formato válido (YYYY-MM-DD)',
        });
        return;
      }
      createdAtFilter.lte = hasta;
    }
    if (createdAtFilter.gte || createdAtFilter.lte) {
      where.created_at = createdAtFilter;
    }

    const [movimientos, total] = await Promise.all([
      prisma.movimientos_inventario.findMany({
        where,
        include: {
          ingredientes: {
            select: { nombre_ing: true, unidad_medida: true },
          },
          usuarios: {
            select: { nombre: true, apellido: true },
          },
        },
        orderBy: [{ created_at: 'desc' }, { id_movimiento: 'desc' }],
        take: limitNum,
        skip: (pageNum - 1) * limitNum,
      }),
      prisma.movimientos_inventario.count({ where }),
    ]);

    const data = movimientos.map(({ ingredientes, usuarios, ...rest }) => ({
      ...rest,
      cantidad_delta: decimalToNumber(rest.cantidad_delta) ?? 0,
      stock_resultante: decimalToNumber(rest.stock_resultante),
      Ingrediente: ingredientes ?? null,
      Usuario: usuarios ?? null,
    }));

    const pagination = buildPagination(pageNum, limitNum, total);

    res.json({
      status: 'success',
      data: { movimientos: data, pagination },
      pagination,
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar movimientos de inventario' });
  }
};
