import {
  Prisma,
  enum_pedidos_estado_entrega,
  enum_pedidos_estado_pago,
} from '@prisma/client';
import { Request, Response } from 'express';
import prisma from '../config/prisma';
import {
  consumirIngredientes,
  revertirConsumoPedido,
  verificarStockMultiReceta,
} from '../services/FIFOService';
import { obtenerTasaVigente } from '../services/TasaCambioService';
import {
  ESTADOS_ENTREGA,
  ESTADOS_PAGO,
  MONEDAS_PAGO_SET as MONEDAS_PAGO,
  ROLES_SET as ROLES_VALIDOS,
  TRANSICIONES_ENTREGA_VALIDAS,
} from '@panqueo/shared';
import { AuthenticatedRequest } from '../types/api';

type RequestWithUser = AuthenticatedRequest & {
  user?: { id?: number };
};

const MAX_PG_INT = 2147483647;
const TRANSICIONES_VALIDAS: Record<string, string | null> = TRANSICIONES_ENTREGA_VALIDAS;

const ESTADO_ENTREGA_TO_PRISMA: Record<string, enum_pedidos_estado_entrega> = {
  'Por Preparar': 'Por_Preparar',
  Por_Preparar: 'Por_Preparar',
  'En Cocina': 'En_Cocina',
  En_Cocina: 'En_Cocina',
  Listo: 'Listo',
  Entregado: 'Entregado',
  Cancelado: 'Cancelado',
};

const ESTADO_ENTREGA_FROM_PRISMA: Record<string, string> = {
  Por_Preparar: 'Por Preparar',
  En_Cocina: 'En Cocina',
};

class TxError extends Error {
  status: number;
  body: Record<string, unknown>;

  constructor(status: number, body: Record<string, unknown>) {
    super(String(body.message || 'Error en transacción'));
    this.status = status;
    this.body = body;
  }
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
  if (val === null || val === undefined || val === '') return null;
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

const formatEstadoEntrega = (estado: unknown): string => {
  if (typeof estado !== 'string') return String(estado ?? '');
  return ESTADO_ENTREGA_FROM_PRISMA[estado] ?? estado;
};

interface PedidoRowLike {
  id_pedido: number;
  id_cliente: number;
  id_receta: number | null;
  fecha_pedido: Date | string;
  fecha_entrega: Date | string;
  costo_total: unknown;
  monto_abonado: unknown;
  estado_pago: string;
  estado_entrega: string;
  es_delivery: boolean;
  direccion_delivery: string | null;
  observaciones: string | null;
  created_at: Date;
  updated_at: Date;
  clientes?: Record<string, unknown> | null;
  pedido_detalles?: Array<{
    id_detalle: number;
    id_pedido: number;
    id_receta: number;
    cantidad: unknown;
    precio_unitario: unknown;
    created_at: Date;
    updated_at: Date;
    recetas?: Record<string, unknown> | null;
  }>;
}

const serializarPedido = (pedido: PedidoRowLike) => {
  const { clientes, pedido_detalles, ...rest } = pedido;
  const base: Record<string, unknown> = {
    ...rest,
    fecha_pedido: formatDateOnly(pedido.fecha_pedido),
    fecha_entrega: formatDateOnly(pedido.fecha_entrega),
    costo_total: decimalToNumber(pedido.costo_total) ?? 0,
    monto_abonado: decimalToNumber(pedido.monto_abonado) ?? 0,
    estado_entrega: formatEstadoEntrega(pedido.estado_entrega),
  };

  if (clientes !== undefined) {
    base.Cliente = clientes ?? null;
  }

  if (pedido_detalles !== undefined) {
    base.DetallePedidos = pedido_detalles.map(({ recetas, ...det }) => ({
      ...det,
      cantidad: decimalToNumber(det.cantidad) ?? 0,
      precio_unitario: decimalToNumber(det.precio_unitario),
      ...(recetas !== undefined ? { Receta: recetas ?? null } : {}),
    }));
  }

  return base;
};

const serializarPago = (pago: {
  id_pago: number;
  id_pedido: number;
  monto_usd: unknown;
  monto_original: unknown;
  moneda: string;
  tasa_bcv_usada: unknown;
  metodo_pago: string;
  referencia: string | null;
  observaciones: string | null;
  usuario_id: number | null;
  fecha_pago: Date;
  created_at: Date;
  updated_at: Date;
  usuarios?: { nombre: string; apellido: string } | null;
}) => {
  const { usuarios, ...rest } = pago;
  return {
    ...rest,
    monto_usd: decimalToNumber(pago.monto_usd) ?? 0,
    monto_original: decimalToNumber(pago.monto_original) ?? 0,
    tasa_bcv_usada: decimalToNumber(pago.tasa_bcv_usada),
    ...(usuarios !== undefined ? { Usuario: usuarios ?? null } : {}),
  };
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

export const listar = async (req: Request, res: Response): Promise<void> => {
  try {
    const estadoEntrega = req.query?.estado_entrega ? String(req.query.estado_entrega).trim() : '';
    const estadoPago = req.query?.estado_pago ? String(req.query.estado_pago).trim() : '';
    const rawIdCliente = req.query?.id_cliente;
    const rawFechaDesde = req.query?.fecha_desde;
    const rawFechaHasta = req.query?.fecha_hasta;
    const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    const page = req.query?.page ?? 1;
    const limit = req.query?.limit ?? 20;

    const pageNum = Math.max(1, parseInt(String(page), 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(String(limit), 10) || 20));

    const where: Prisma.pedidosWhereInput = {};
    if (estadoEntrega) {
      where.estado_entrega = (ESTADO_ENTREGA_TO_PRISMA[estadoEntrega] ??
        estadoEntrega) as enum_pedidos_estado_entrega;
    }
    if (estadoPago) {
      where.estado_pago = estadoPago as enum_pedidos_estado_pago;
    }

    if (rawIdCliente !== undefined && String(rawIdCliente).trim() !== '') {
      const idCliente = parseId(String(rawIdCliente).trim());
      if (idCliente === null) {
        const pagination = buildPagination(pageNum, limitNum, 0);
        res.json({
          status: 'success',
          data: { pedidos: [], total: 0, pagination },
          pagination,
        });
        return;
      }
      where.id_cliente = idCliente;
    }

    // Rango de fechas inclusivo sobre fecha_entrega (YYYY-MM-DD).
    const fechaFilter: Prisma.DateTimeFilter = {};
    if (rawFechaDesde !== undefined && String(rawFechaDesde).trim() !== '') {
      const desdeISO = normalizarFechaISO(rawFechaDesde);
      if (!desdeISO) {
        res.status(400).json({
          status: 'error',
          code: 'FECHA_INVALIDA',
          message: 'El parámetro fecha_desde debe tener formato válido (YYYY-MM-DD)',
        });
        return;
      }
      fechaFilter.gte = toDateOnly(desdeISO);
    }
    if (rawFechaHasta !== undefined && String(rawFechaHasta).trim() !== '') {
      const hastaISO = normalizarFechaISO(rawFechaHasta);
      if (!hastaISO) {
        res.status(400).json({
          status: 'error',
          code: 'FECHA_INVALIDA',
          message: 'El parámetro fecha_hasta debe tener formato válido (YYYY-MM-DD)',
        });
        return;
      }
      fechaFilter.lte = toDateOnly(hastaISO);
    }
    if (fechaFilter.gte || fechaFilter.lte) {
      where.fecha_entrega = fechaFilter;
    }

    if (q) {
      const qOr: Prisma.pedidosWhereInput[] = [
        { clientes: { nombre: { contains: q, mode: 'insensitive' } } },
        { clientes: { apellido: { contains: q, mode: 'insensitive' } } },
        { clientes: { cedula: { contains: q, mode: 'insensitive' } } },
        { observaciones: { contains: q, mode: 'insensitive' } },
        { direccion_delivery: { contains: q, mode: 'insensitive' } },
      ];
      const qId = parseId(q.replace(/^#/, ''));
      if (qId !== null) {
        qOr.push({ id_pedido: qId });
      }
      where.OR = qOr;
    }

    const [pedidos, total] = await Promise.all([
      prisma.pedidos.findMany({
        where,
        include: {
          clientes: {
            select: { nombre: true, apellido: true, cedula: true },
          },
        },
        take: limitNum,
        skip: (pageNum - 1) * limitNum,
        orderBy: [{ fecha_pedido: 'desc' }, { id_pedido: 'desc' }],
      }),
      prisma.pedidos.count({ where }),
    ]);

    const pagination = buildPagination(pageNum, limitNum, total);

    res.json({
      status: 'success',
      data: {
        pedidos: pedidos.map(serializarPedido),
        total,
        pagination,
      },
      pagination,
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar pedidos' });
  }
};

export const obtener = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const pedido = await prisma.pedidos.findUnique({
      where: { id_pedido: id },
      include: {
        clientes: true,
        pedido_detalles: {
          include: {
            recetas: { select: { nombre_receta: true } },
          },
          orderBy: { id_detalle: 'asc' },
        },
      },
    });

    if (!pedido) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    res.json({ status: 'success', data: serializarPedido(pedido) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener pedido' });
  }
};

export const validarStock = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const items = Array.isArray(body.items)
      ? body.items
      : Array.isArray(body.detalles)
        ? body.detalles
        : null;

    if (!items || items.length === 0) {
      res.status(400).json({
        status: 'error',
        message: 'Debe enviar un arreglo de items con id_receta y cantidad',
      });
      return;
    }

    for (const item of items) {
      const idReceta = Number((item as { id_receta?: unknown })?.id_receta);
      const cantidad = parseFloat(String((item as { cantidad?: unknown })?.cantidad));
      if (!Number.isInteger(idReceta) || idReceta <= 0 || !Number.isFinite(cantidad) || cantidad <= 0) {
        res.status(400).json({
          status: 'error',
          message: 'Cada item debe tener un id_receta válido y una cantidad mayor a cero',
        });
        return;
      }
    }

    const resultado = await verificarStockMultiReceta(
      items as Array<{ id_receta: number | string; cantidad?: number | string | null }>,
    );
    res.json({ status: 'success', data: resultado });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al validar stock del pedido' });
  }
};

export const crear = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const {
      id_cliente,
      fecha_entrega,
      detalles,
      costo_total,
      estado_pago,
      monto_abonado,
      es_delivery,
      direccion_delivery,
      observaciones,
    } = body;

    if (!id_cliente) {
      res.status(400).json({ status: 'error', message: 'El ID del cliente es requerido' });
      return;
    }

    const hoy = hoyVET();
    const fechaEntregaISO = normalizarFechaISO(fecha_entrega);
    if (!fechaEntregaISO) {
      res.status(400).json({ status: 'error', message: 'La fecha de entrega es requerida y debe ser válida' });
      return;
    }
    if (fechaEntregaISO < hoy) {
      res.status(400).json({ status: 'error', message: 'La fecha de entrega no puede ser anterior a hoy' });
      return;
    }

    if (es_delivery && (!direccion_delivery || !String(direccion_delivery).trim())) {
      res.status(400).json({ status: 'error', message: 'La dirección de delivery es requerida' });
      return;
    }

    if (
      estado_pago !== undefined &&
      !ESTADOS_PAGO.includes(estado_pago as (typeof ESTADOS_PAGO)[number])
    ) {
      res.status(400).json({ status: 'error', message: 'Estado de pago inválido' });
      return;
    }

    const clienteId = parseId(id_cliente);
    if (clienteId === null) {
      res.status(400).json({ status: 'error', message: 'Cliente no encontrado' });
      return;
    }

    const items = Array.isArray(detalles) ? detalles : [];
    if (items.length === 0) {
      res.status(400).json({ status: 'error', message: 'El pedido debe incluir al menos una receta' });
      return;
    }

    const rawIdsRecetas = [...new Set(items.map((d) => (d as { id_receta?: unknown })?.id_receta))];
    if (rawIdsRecetas.some((id) => !id)) {
      res.status(400).json({ status: 'error', message: 'Cada detalle debe referenciar una receta válida' });
      return;
    }
    const idsRecetas = [...new Set(rawIdsRecetas.map((id) => Number(id)))];
    if (idsRecetas.some((id) => !Number.isInteger(id) || id <= 0)) {
      res.status(400).json({ status: 'error', message: 'Una o más recetas no existen' });
      return;
    }

    let tienePreciosEnDetalles = false;
    for (const item of items) {
      const det = item as { cantidad?: unknown; precio_unitario?: unknown };
      const cantidad = parseFloat(String(det.cantidad));
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        res.status(400).json({ status: 'error', message: 'Cada detalle debe tener una cantidad mayor a cero' });
        return;
      }
      if (det.precio_unitario != null) {
        const precio = parseFloat(String(det.precio_unitario));
        if (!Number.isFinite(precio) || precio < 0) {
          res.status(400).json({
            status: 'error',
            message: 'El precio unitario de cada detalle debe ser mayor o igual a cero',
          });
          return;
        }
        tienePreciosEnDetalles = true;
      }
    }

    // Fuente de verdad: si los detalles traen precios, el servidor calcula el total (evita manipulación del body)
    const costoCalculado = redondear2(
      items.reduce((sum, item) => {
        const det = item as { cantidad?: unknown; precio_unitario?: unknown };
        return (
          sum +
          parseFloat(String(det.cantidad)) * (parseFloat(String(det.precio_unitario ?? 0)) || 0)
        );
      }, 0),
    );
    const costoBody = costo_total != null ? parseFloat(String(costo_total)) : NaN;
    const costoFinal = tienePreciosEnDetalles
      ? costoCalculado
      : Number.isFinite(costoBody)
        ? redondear2(costoBody)
        : costoCalculado;

    if (!Number.isFinite(costoFinal) || costoFinal < 0) {
      res.status(400).json({ status: 'error', message: 'El costo total del pedido es inválido' });
      return;
    }

    // Validar y reconciliar estado_pago / monto_abonado
    let abonoFinal = 0;
    let pagoFinal: enum_pedidos_estado_pago = (estado_pago as enum_pedidos_estado_pago) || 'Pendiente';

    if (monto_abonado != null) {
      const abonoNum = parseFloat(String(monto_abonado));
      if (!Number.isFinite(abonoNum) || abonoNum < 0) {
        res.status(400).json({ status: 'error', message: 'Monto de abono inválido' });
        return;
      }
      if (abonoNum > costoFinal) {
        res.status(400).json({
          status: 'error',
          message: 'El abono no puede superar el costo total del pedido',
        });
        return;
      }
      abonoFinal = redondear2(abonoNum);
    }

    if (pagoFinal === 'Pagado') {
      abonoFinal = costoFinal;
    } else if (monto_abonado != null) {
      if (costoFinal > 0 && abonoFinal >= costoFinal) {
        pagoFinal = 'Pagado';
        abonoFinal = costoFinal;
      } else if (abonoFinal > 0) {
        pagoFinal = 'Abonado';
      } else {
        pagoFinal = 'Pendiente';
        abonoFinal = 0;
      }
    } else if (pagoFinal === 'Abonado') {
      res.status(400).json({
        status: 'error',
        message: 'Debe indicar un monto abonado mayor a cero para estado Abonado',
      });
      return;
    } else {
      abonoFinal = 0;
      pagoFinal = 'Pendiente';
    }

    const idRecetaUnica = idsRecetas.length === 1 ? idsRecetas[0] : null;

    const pedidoCompleto = await prisma.$transaction(async (tx) => {
      const cliente = await tx.clientes.findUnique({ where: { id_cliente: clienteId } });
      if (!cliente) {
        throw new TxError(400, { status: 'error', message: 'Cliente no encontrado' });
      }

      const recetas = await tx.recetas.findMany({
        where: { id_receta: { in: idsRecetas } },
      });
      if (recetas.length !== idsRecetas.length) {
        throw new TxError(400, { status: 'error', message: 'Una o más recetas no existen' });
      }

      const now = new Date();
      // Siempre nace en 'Por Preparar' para impedir bypass del consumo FIFO
      const pedido = await tx.pedidos.create({
        data: {
          id_cliente: clienteId,
          id_receta: idRecetaUnica,
          fecha_pedido: toDateOnly(hoy),
          fecha_entrega: toDateOnly(fechaEntregaISO),
          costo_total: costoFinal,
          estado_entrega: 'Por_Preparar',
          estado_pago: pagoFinal,
          monto_abonado: abonoFinal,
          es_delivery: Boolean(es_delivery),
          direccion_delivery: es_delivery ? String(direccion_delivery).trim() : null,
          observaciones: observaciones ? String(observaciones) : null,
          created_at: now,
          updated_at: now,
        },
      });

      await tx.pedido_detalles.createMany({
        data: items.map((item) => {
          const d = item as { id_receta: unknown; cantidad: unknown; precio_unitario?: unknown };
          return {
            id_pedido: pedido.id_pedido,
            id_receta: Number(d.id_receta),
            cantidad: parseFloat(String(d.cantidad)),
            precio_unitario: d.precio_unitario != null ? parseFloat(String(d.precio_unitario)) : null,
            created_at: now,
            updated_at: now,
          };
        }),
      });

      return tx.pedidos.findUnique({
        where: { id_pedido: pedido.id_pedido },
        include: {
          clientes: { select: { nombre: true, apellido: true, cedula: true } },
          pedido_detalles: {
            include: { recetas: { select: { nombre_receta: true } } },
          },
        },
      });
    });

    if (!pedidoCompleto) {
      res.status(500).json({ status: 'error', message: 'Error al crear pedido' });
      return;
    }

    res.status(201).json({ status: 'success', data: serializarPedido(pedidoCompleto) });
  } catch (error) {
    if (error instanceof TxError) {
      res.status(error.status).json(error.body);
      return;
    }
    res.status(500).json({ status: 'error', message: 'Error al crear pedido' });
  }
};

export const cambiarEstado = async (req: Request, res: Response): Promise<void> => {
  try {
    const reqWithUser = req as RequestWithUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const { estado_entrega, estado_pago, monto_abonado } = body;
    const rol = reqWithUser.usuario?.rol;

    if (!rol || !ROLES_VALIDOS.has(rol)) {
      res.status(403).json({ status: 'error', code: 'NO_AUTORIZADO', message: 'No autorizado' });
      return;
    }

    if (
      estado_entrega !== undefined &&
      !ESTADOS_ENTREGA.includes(estado_entrega as (typeof ESTADOS_ENTREGA)[number])
    ) {
      res.status(400).json({ status: 'error', message: 'Estado de entrega inválido' });
      return;
    }
    if (
      estado_pago !== undefined &&
      !ESTADOS_PAGO.includes(estado_pago as (typeof ESTADOS_PAGO)[number])
    ) {
      res.status(400).json({ status: 'error', message: 'Estado de pago inválido' });
      return;
    }

    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const usuarioId = reqWithUser.usuario?.id_usuario ?? reqWithUser.user?.id;

    const pedidoActualizado = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_pedido FROM "pedidos" WHERE "id_pedido" = ${id} FOR UPDATE`;

      const pedido = await tx.pedidos.findUnique({
        where: { id_pedido: id },
      });

      if (!pedido) {
        throw new TxError(404, { status: 'error', message: 'Pedido no encontrado' });
      }

      const estadoActual = formatEstadoEntrega(pedido.estado_entrega);
      const cambiaPago = estado_pago !== undefined || monto_abonado !== undefined;
      const cambiaEntrega = estado_entrega !== undefined && estado_entrega !== estadoActual;

      // RBAC por rol operativo sobre transiciones y pagos
      if (rol === 'vendedor') {
        if (estado_entrega !== undefined) {
          const esEntregaValidaVendedor = estadoActual === 'Listo' && estado_entrega === 'Entregado';
          if (cambiaEntrega && !esEntregaValidaVendedor) {
            throw new TxError(403, {
              status: 'error',
              code: 'NO_AUTORIZADO',
              message: 'Un vendedor solo puede actualizar pagos o marcar pedidos Listos como Entregados',
            });
          }
          if (!cambiaEntrega && !cambiaPago && estado_entrega !== 'Entregado') {
            throw new TxError(403, {
              status: 'error',
              code: 'NO_AUTORIZADO',
              message: 'Un vendedor solo puede actualizar pagos o marcar pedidos Listos como Entregados',
            });
          }
        }
      } else if (rol === 'cocinero') {
        if (cambiaPago) {
          throw new TxError(403, {
            status: 'error',
            code: 'NO_AUTORIZADO',
            message: 'Un cocinero no está autorizado para modificar el estado de pago',
          });
        }
        if (estado_entrega !== undefined) {
          const esTransicionCocina =
            (estadoActual === 'Por Preparar' && estado_entrega === 'En Cocina') ||
            (estadoActual === 'En Cocina' && estado_entrega === 'Listo');
          if (!esTransicionCocina) {
            throw new TxError(403, {
              status: 'error',
              code: 'NO_AUTORIZADO',
              message:
                'Un cocinero solo puede avanzar pedidos de Por Preparar a En Cocina y de En Cocina a Listo',
            });
          }
        }
      }

      // Máquina de estados estricta: Por Preparar -> En Cocina -> Listo -> Entregado
      if (estado_entrega === 'En Cocina' && estadoActual === 'En Cocina') {
        throw new TxError(400, {
          status: 'error',
          message: 'El pedido ya se encuentra "En Cocina": los ingredientes ya fueron descontados (FIFO).',
        });
      }

      let nuevoEstadoEntrega = pedido.estado_entrega;
      if (cambiaEntrega) {
        const estadoDestino = String(estado_entrega);
        if (TRANSICIONES_VALIDAS[estadoActual] !== estadoDestino) {
          throw new TxError(400, {
            status: 'error',
            message: `Transición de estado inválida: "${estadoActual}" -> "${estadoDestino}"`,
          });
        }

        if (estadoDestino === 'En Cocina') {
          try {
            await consumirIngredientes(pedido.id_pedido, {
              tx,
              pedido,
              skipPedidoSave: true,
              ...(usuarioId != null ? { usuarioId } : {}),
            });
          } catch (fifoError: unknown) {
            const message =
              fifoError instanceof Error ? fifoError.message : 'Error al descontar inventario';
            throw new TxError(400, { status: 'error', message });
          }
        }

        nuevoEstadoEntrega = ESTADO_ENTREGA_TO_PRISMA[estadoDestino];
      }

      // Coherencia estricta de pagos
      const costoTotal = redondear2(decimalToNumber(pedido.costo_total) ?? 0);
      let nuevoEstadoPago = pedido.estado_pago;
      let nuevoMontoAbonado = redondear2(decimalToNumber(pedido.monto_abonado) ?? 0);

      if (monto_abonado != null) {
        const abono = parseFloat(String(monto_abonado));
        if (!Number.isFinite(abono) || abono < 0) {
          throw new TxError(400, { status: 'error', message: 'Monto de abono inválido' });
        }
        if (abono > costoTotal) {
          throw new TxError(400, {
            status: 'error',
            message: 'El abono no puede superar el costo total del pedido',
          });
        }

        if (estado_pago === 'Pagado') {
          nuevoEstadoPago = 'Pagado';
          nuevoMontoAbonado = costoTotal;
        } else {
          nuevoMontoAbonado = redondear2(abono);
          if (costoTotal > 0 && nuevoMontoAbonado >= costoTotal) {
            nuevoEstadoPago = 'Pagado';
            nuevoMontoAbonado = costoTotal;
          } else if (nuevoMontoAbonado > 0) {
            nuevoEstadoPago = 'Abonado';
          } else {
            nuevoEstadoPago = 'Pendiente';
          }
        }
      } else if (estado_pago) {
        if (estado_pago === 'Pagado') {
          nuevoEstadoPago = 'Pagado';
          nuevoMontoAbonado = costoTotal;
        } else if (estado_pago === 'Pendiente') {
          nuevoEstadoPago = 'Pendiente';
          nuevoMontoAbonado = 0;
        } else if (estado_pago === 'Abonado') {
          if (nuevoMontoAbonado <= 0) {
            throw new TxError(400, {
              status: 'error',
              message: 'Debe indicar un monto abonado mayor a cero para estado Abonado',
            });
          }
          nuevoEstadoPago = 'Abonado';
        }
      }

      return tx.pedidos.update({
        where: { id_pedido: pedido.id_pedido },
        data: {
          estado_entrega: nuevoEstadoEntrega,
          estado_pago: nuevoEstadoPago,
          monto_abonado: nuevoMontoAbonado,
          updated_at: new Date(),
        },
      });
    });

    res.json({ status: 'success', data: serializarPedido(pedidoActualizado) });
  } catch (error) {
    if (error instanceof TxError) {
      res.status(error.status).json(error.body);
      return;
    }
    res.status(500).json({ status: 'error', message: 'Error al actualizar estado' });
  }
};

export const listarPagos = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const pedido = await prisma.pedidos.findUnique({
      where: { id_pedido: id },
    });
    if (!pedido) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const pagosRaw = await prisma.pagos_pedido.findMany({
      where: { id_pedido: pedido.id_pedido },
      include: {
        usuarios: { select: { nombre: true, apellido: true } },
      },
      orderBy: [{ fecha_pago: 'asc' }, { id_pago: 'asc' }],
    });

    const pagos = pagosRaw.map(serializarPago);
    const totalAbonadoUsd =
      pagos.length > 0
        ? redondear2(pagos.reduce((sum, p) => sum + p.monto_usd, 0))
        : redondear2(decimalToNumber(pedido.monto_abonado) ?? 0);
    const costoTotal = redondear2(decimalToNumber(pedido.costo_total) ?? 0);
    const saldoPendienteUsd = redondear2(Math.max(0, costoTotal - totalAbonadoUsd));

    res.json({
      status: 'success',
      data: {
        pagos,
        total_abonado_usd: totalAbonadoUsd,
        saldo_pendiente_usd: saldoPendienteUsd,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar pagos del pedido' });
  }
};

export const registrarPago = async (req: Request, res: Response): Promise<void> => {
  try {
    const reqWithUser = req as RequestWithUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const {
      monto,
      moneda = 'USD',
      metodo_pago,
      referencia,
      observaciones,
    } = body;

    const montoNum = parseFloat(String(monto));
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      res.status(400).json({ status: 'error', message: 'El monto debe ser mayor a cero' });
      return;
    }

    const monedaNorm = String(moneda || 'USD').trim();
    if (!MONEDAS_PAGO.has(monedaNorm)) {
      res.status(400).json({ status: 'error', message: 'Moneda inválida (use USD, Bs o EUR)' });
      return;
    }

    const metodoNorm = String(metodo_pago || '').trim();
    if (!metodoNorm) {
      res.status(400).json({ status: 'error', message: 'El método de pago es requerido' });
      return;
    }

    let montoUsd = redondear2(montoNum);
    let tasaBcvUsada: number | null = null;

    if (monedaNorm === 'Bs' || monedaNorm === 'EUR') {
      const tasaReg = await obtenerTasaVigente();
      const tasaUsd = decimalToNumber(tasaReg?.valor_bs_por_usd) ?? NaN;
      const tasaEur = decimalToNumber(tasaReg?.valor_bs_por_eur) ?? NaN;

      if (monedaNorm === 'Bs') {
        if (!Number.isFinite(tasaUsd) || tasaUsd <= 0) {
          res.status(400).json({
            status: 'error',
            message: 'No existe tasa BCV vigente para convertir Bs a USD',
          });
          return;
        }
        tasaBcvUsada = tasaUsd;
        montoUsd = redondear2(montoNum / tasaUsd);
      } else {
        if (!Number.isFinite(tasaUsd) || tasaUsd <= 0 || !Number.isFinite(tasaEur) || tasaEur <= 0) {
          res.status(400).json({
            status: 'error',
            message: 'No existe tasa BCV vigente (USD/EUR) para convertir EUR a USD',
          });
          return;
        }
        tasaBcvUsada = tasaEur;
        montoUsd = redondear2(montoNum * (tasaEur / tasaUsd));
      }
    }

    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const usuarioId = reqWithUser.usuario?.id_usuario ?? reqWithUser.user?.id ?? null;

    const resultado = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_pedido FROM "pedidos" WHERE "id_pedido" = ${id} FOR UPDATE`;

      const pedido = await tx.pedidos.findUnique({
        where: { id_pedido: id },
      });
      if (!pedido) {
        throw new TxError(404, { status: 'error', message: 'Pedido no encontrado' });
      }
      if (formatEstadoEntrega(pedido.estado_entrega) === 'Cancelado') {
        throw new TxError(400, {
          status: 'error',
          message: 'No se pueden registrar pagos en un pedido Cancelado',
        });
      }

      const now = new Date();
      const pago = await tx.pagos_pedido.create({
        data: {
          id_pedido: pedido.id_pedido,
          monto_usd: montoUsd,
          monto_original: redondear2(montoNum),
          moneda: monedaNorm,
          tasa_bcv_usada: tasaBcvUsada,
          metodo_pago: metodoNorm,
          referencia: referencia ? String(referencia).trim() : null,
          observaciones: observaciones ? String(observaciones).trim() : null,
          usuario_id: usuarioId,
          fecha_pago: now,
          created_at: now,
          updated_at: now,
        },
      });

      const todosPagos = await tx.pagos_pedido.findMany({
        where: { id_pedido: pedido.id_pedido },
        select: { monto_usd: true },
      });
      const totalAbonado = redondear2(
        todosPagos.reduce((sum, p) => sum + (decimalToNumber(p.monto_usd) ?? 0), 0),
      );
      const costoTotal = redondear2(decimalToNumber(pedido.costo_total) ?? 0);

      // Respeta CHECK (monto_abonado <= costo_total) en PostgreSQL; el detalle exacto queda en pagos_pedido
      const montoAbonadoFinal = costoTotal > 0 ? redondear2(Math.min(totalAbonado, costoTotal)) : 0;
      let estadoPagoFinal: enum_pedidos_estado_pago;
      if (totalAbonado >= costoTotal && (costoTotal > 0 || totalAbonado > 0)) {
        estadoPagoFinal = 'Pagado';
      } else if (totalAbonado > 0) {
        estadoPagoFinal = 'Abonado';
      } else {
        estadoPagoFinal = 'Pendiente';
      }

      const pedidoActualizado = await tx.pedidos.update({
        where: { id_pedido: pedido.id_pedido },
        data: {
          monto_abonado: montoAbonadoFinal,
          estado_pago: estadoPagoFinal,
          updated_at: now,
        },
      });

      return { pago, pedidoActualizado };
    });

    res.status(201).json({
      status: 'success',
      data: {
        pago: serializarPago(resultado.pago),
        pedido: {
          id_pedido: resultado.pedidoActualizado.id_pedido,
          monto_abonado: decimalToNumber(resultado.pedidoActualizado.monto_abonado) ?? 0,
          estado_pago: resultado.pedidoActualizado.estado_pago,
          costo_total: decimalToNumber(resultado.pedidoActualizado.costo_total) ?? 0,
        },
      },
    });
  } catch (error) {
    if (error instanceof TxError) {
      res.status(error.status).json(error.body);
      return;
    }
    res.status(500).json({ status: 'error', message: 'Error al registrar pago del pedido' });
  }
};

export const cancelar = async (req: Request, res: Response): Promise<void> => {
  try {
    const reqWithUser = req as RequestWithUser;
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const { reintegrar_inventario = true, motivo = '' } = body;

    const id = parseId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
      return;
    }

    const usuarioId = reqWithUser.usuario?.id_usuario ?? reqWithUser.user?.id ?? null;

    const resultado = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id_pedido FROM "pedidos" WHERE "id_pedido" = ${id} FOR UPDATE`;

      const pedido = await tx.pedidos.findUnique({
        where: { id_pedido: id },
      });
      if (!pedido) {
        throw new TxError(404, { status: 'error', message: 'Pedido no encontrado' });
      }

      const estadoActual = formatEstadoEntrega(pedido.estado_entrega);
      if (estadoActual === 'Cancelado' || estadoActual === 'Entregado') {
        throw new TxError(400, {
          status: 'error',
          message: `No se puede cancelar un pedido en estado "${estadoActual}"`,
        });
      }

      const resultadoFifo = await revertirConsumoPedido(pedido.id_pedido, {
        tx,
        reintegrar: reintegrar_inventario !== false,
        motivo: String(motivo || '').trim(),
        usuarioId,
      });

      const pedidoActualizado = await tx.pedidos.update({
        where: { id_pedido: pedido.id_pedido },
        data: {
          estado_entrega: 'Cancelado',
          updated_at: new Date(),
        },
      });

      return { pedidoActualizado, resultadoFifo };
    });

    res.json({
      status: 'success',
      message: 'Pedido cancelado correctamente',
      data: {
        pedido: serializarPedido(resultado.pedidoActualizado),
        reintegrado: resultado.resultadoFifo.reintegrado,
        lotes_afectados: resultado.resultadoFifo.lotes_afectados,
      },
    });
  } catch (error) {
    if (error instanceof TxError) {
      res.status(error.status).json(error.body);
      return;
    }
    res.status(500).json({ status: 'error', message: 'Error al cancelar pedido' });
  }
};

export default {
  listar,
  obtener,
  validarStock,
  crear,
  cambiarEstado,
  listarPagos,
  registrarPago,
  cancelar,
};
