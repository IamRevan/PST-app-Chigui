import { Response } from 'express';
import { enum_lista_compras_estado, enum_lotes_moneda, Prisma } from '@prisma/client';
import prisma from '../config/prisma';
import { AuthenticatedRequest } from '../types/api';

interface DetallePayload {
  id_ingrediente: number | string;
  cantidad_sugerida: number | string;
  cantidad_comprada?: number | string | null;
  precio_estimado_unitario?: number | string | null;
}

interface LegacyUserRequest extends AuthenticatedRequest {
  user?: {
    id?: number;
  };
}

const MAX_PG_INT = 2147483647;

const LISTA_INCLUDE = {
  detalle_lista_compras: {
    include: {
      ingredientes: true,
    },
  },
} as const;

type ListaConDetalles = Prisma.lista_comprasGetPayload<{
  include: typeof LISTA_INCLUDE;
}>;

const ESTADO_TO_PRISMA: Record<string, enum_lista_compras_estado> = {
  Borrador: 'Borrador',
  'En Progreso': 'En_Progreso',
  En_Progreso: 'En_Progreso',
  Completada: 'Completada',
};

const ESTADO_FROM_PRISMA: Record<string, string> = {
  En_Progreso: 'En Progreso',
};

const parseEstadoLista = (raw: unknown): enum_lista_compras_estado | null => {
  if (typeof raw !== 'string') return null;
  return ESTADO_TO_PRISMA[raw.trim()] ?? null;
};

const formatEstadoLista = (estado: unknown): string => {
  if (typeof estado !== 'string') return String(estado ?? '');
  return ESTADO_FROM_PRISMA[estado] ?? estado;
};

const parseListaId = (rawId: unknown): number | null => {
  if (typeof rawId === 'number') {
    return Number.isInteger(rawId) && rawId > 0 && rawId <= MAX_PG_INT ? rawId : null;
  }
  if (typeof rawId !== 'string' || !/^\d+$/.test(rawId)) return null;
  const id = Number(rawId);
  return Number.isSafeInteger(id) && id > 0 && id <= MAX_PG_INT ? id : null;
};

const hoyVET = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const sumarMesesISO = (fechaISO: string, meses: number): string => {
  const fecha = new Date(`${fechaISO}T00:00:00Z`);
  fecha.setUTCMonth(fecha.getUTCMonth() + meses);
  return fecha.toISOString().slice(0, 10);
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

const isoToUtcDate = (fechaISO: string): Date => new Date(`${fechaISO}T00:00:00.000Z`);

const formatDateOnly = (value: unknown): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  return String(value);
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
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : null;
};

const validarDetalles = (detalles: DetallePayload[]): string | null => {
  for (const d of detalles) {
    const idIng = Number(d?.id_ingrediente);
    if (!Number.isInteger(idIng) || idIng <= 0) {
      return 'Cada detalle debe tener un id_ingrediente válido';
    }
    const sugerida = parseFloat(String(d?.cantidad_sugerida));
    if (!Number.isFinite(sugerida) || sugerida <= 0) {
      return 'Cada detalle debe tener una cantidad sugerida mayor a cero';
    }
    if (d.cantidad_comprada != null) {
      const comprada = parseFloat(String(d.cantidad_comprada));
      if (!Number.isFinite(comprada) || comprada < 0) {
        return 'La cantidad comprada debe ser mayor o igual a cero';
      }
    }
    if (d.precio_estimado_unitario != null) {
      const precio = parseFloat(String(d.precio_estimado_unitario));
      if (!Number.isFinite(precio) || precio < 0) {
        return 'El precio estimado unitario debe ser mayor o igual a cero';
      }
    }
  }
  return null;
};

const serializarListaBase = (lista: Prisma.lista_comprasGetPayload<Record<string, never>>) => ({
  id_lista: lista.id_lista,
  fecha_creacion: formatDateOnly(lista.fecha_creacion),
  estado_lista: formatEstadoLista(lista.estado_lista),
  observaciones: lista.observaciones,
  created_at: lista.created_at,
  updated_at: lista.updated_at,
});

const serializarLista = (lista: ListaConDetalles) => ({
  ...serializarListaBase(lista),
  DetalleListaCompras: (lista.detalle_lista_compras ?? []).map((d) => ({
    id_detalle_lista: d.id_detalle_lista,
    id_lista: d.id_lista,
    id_ingrediente: d.id_ingrediente,
    cantidad_sugerida: decimalToNumber(d.cantidad_sugerida) ?? 0,
    cantidad_comprada: decimalToNumber(d.cantidad_comprada) ?? 0,
    precio_estimado_unitario: decimalToNumber(d.precio_estimado_unitario),
    created_at: d.created_at,
    updated_at: d.updated_at,
    Ingrediente: d.ingredientes
      ? {
          id_ingrediente: d.ingredientes.id_ingrediente,
          nombre_ing: d.ingredientes.nombre_ing,
          stock_minimo: decimalToNumber(d.ingredientes.stock_minimo) ?? 0,
          unidad_medida: d.ingredientes.unidad_medida,
          id_proveedor: d.ingredientes.id_proveedor,
          categoria: d.ingredientes.categoria,
          created_at: d.ingredientes.created_at,
          updated_at: d.ingredientes.updated_at,
        }
      : null,
  })),
});

const buildDetalleRows = (
  idLista: number,
  detalles: DetallePayload[],
  now: Date
): Prisma.detalle_lista_comprasCreateManyInput[] =>
  detalles.map((d) => ({
    id_lista: idLista,
    id_ingrediente: Number(d.id_ingrediente),
    cantidad_sugerida: parseFloat(String(d.cantidad_sugerida)),
    cantidad_comprada: d.cantidad_comprada != null ? parseFloat(String(d.cantidad_comprada)) : 0,
    precio_estimado_unitario:
      d.precio_estimado_unitario != null ? parseFloat(String(d.precio_estimado_unitario)) : null,
    created_at: now,
    updated_at: now,
  }));

export const listarListas = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const estadoRaw = typeof req.query?.estado === 'string' ? req.query.estado.trim() : '';
    const where: Prisma.lista_comprasWhereInput = {};

    if (estadoRaw) {
      const estadoParsed = parseEstadoLista(estadoRaw);
      if (!estadoParsed) {
        res.status(400).json({ status: 'error', message: 'Estado de lista inválido' });
        return;
      }
      where.estado_lista = estadoParsed;
    }

    const listas = await prisma.lista_compras.findMany({
      where,
      include: LISTA_INCLUDE,
      orderBy: [{ fecha_creacion: 'desc' }, { id_lista: 'desc' }],
    });

    res.json({ status: 'success', data: listas.map(serializarLista) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al listar compras' });
  }
};

export const crearLista = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const detalles = body.detalles as DetallePayload[] | undefined;
    const observaciones = body.observaciones;
    const fecha_creacion = body.fecha_creacion;

    if (Array.isArray(detalles) && detalles.length > 0) {
      const errMsg = validarDetalles(detalles);
      if (errMsg) {
        res.status(400).json({ status: 'error', message: errMsg });
        return;
      }
    }

    const fechaISO = normalizarFechaISO(fecha_creacion) ?? hoyVET();
    const fechaCreacionDate = isoToUtcDate(fechaISO);

    const listaCompleta = await prisma.$transaction(async (tx) => {
      const now = new Date();
      const lista = await tx.lista_compras.create({
        data: {
          fecha_creacion: fechaCreacionDate,
          estado_lista: 'Borrador',
          observaciones: observaciones != null ? String(observaciones) : null,
          created_at: now,
          updated_at: now,
        },
      });

      if (Array.isArray(detalles) && detalles.length > 0) {
        await tx.detalle_lista_compras.createMany({
          data: buildDetalleRows(lista.id_lista, detalles, now),
        });
      }

      return tx.lista_compras.findUnique({
        where: { id_lista: lista.id_lista },
        include: LISTA_INCLUDE,
      });
    });

    if (!listaCompleta) {
      res.status(500).json({ status: 'error', message: 'Error al crear lista de compras' });
      return;
    }

    res.status(201).json({ status: 'success', data: serializarLista(listaCompleta) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al crear lista de compras' });
  }
};

type ActualizarResultado =
  | { kind: 'not_found' }
  | { kind: 'bad_request'; message: string }
  | { kind: 'ok'; lista: ListaConDetalles };

export const actualizarLista = async (req: AuthenticatedRequest, res: Response): Promise<void> => {
  try {
    const id = parseListaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const estadoRaw = body.estado_lista;
    const observaciones = body.observaciones;
    const detalles = body.detalles as DetallePayload[] | undefined;

    const resultado = await prisma.$transaction<ActualizarResultado>(async (tx) => {
      await tx.$queryRaw`SELECT id_lista FROM "lista_compras" WHERE "id_lista" = ${id} FOR UPDATE`;

      const lista = await tx.lista_compras.findUnique({
        where: { id_lista: id },
      });
      if (!lista) {
        return { kind: 'not_found' };
      }

      // Bloquea cualquier modificación de ítems o reversión de estado en listas Completadas (RF-02)
      if (lista.estado_lista === 'Completada') {
        if (detalles) {
          return {
            kind: 'bad_request',
            message: 'La lista está Completada: sus ítems ya están registrados como lotes',
          };
        }
        if (estadoRaw && estadoRaw !== 'Completada') {
          return {
            kind: 'bad_request',
            message: 'No se puede revertir el estado de una lista Completada',
          };
        }
      } else if (estadoRaw === 'Completada') {
        return {
          kind: 'bad_request',
          message: 'Para completar la lista y generar los lotes utilice el endpoint /completar',
        };
      }

      let estadoParsed: enum_lista_compras_estado | undefined;
      if (estadoRaw) {
        const parsed = parseEstadoLista(estadoRaw);
        if (!parsed) {
          return { kind: 'bad_request', message: 'Estado de lista inválido' };
        }
        estadoParsed = parsed;
      }

      if (Array.isArray(detalles)) {
        const errMsg = validarDetalles(detalles);
        if (errMsg) {
          return { kind: 'bad_request', message: errMsg };
        }
      }

      const now = new Date();
      const updateData: Prisma.lista_comprasUpdateInput = {
        updated_at: now,
      };
      if (estadoParsed) {
        updateData.estado_lista = estadoParsed;
      }
      if (observaciones !== undefined) {
        updateData.observaciones = observaciones === null ? null : String(observaciones);
      }

      await tx.lista_compras.update({
        where: { id_lista: id },
        data: updateData,
      });

      if (Array.isArray(detalles)) {
        await tx.detalle_lista_compras.deleteMany({
          where: { id_lista: id },
        });
        if (detalles.length > 0) {
          await tx.detalle_lista_compras.createMany({
            data: buildDetalleRows(id, detalles, now),
          });
        }
      }

      const listaCompleta = await tx.lista_compras.findUnique({
        where: { id_lista: id },
        include: LISTA_INCLUDE,
      });

      if (!listaCompleta) {
        return { kind: 'not_found' };
      }

      return { kind: 'ok', lista: listaCompleta };
    });

    if (resultado.kind === 'not_found') {
      res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
      return;
    }
    if (resultado.kind === 'bad_request') {
      res.status(400).json({ status: 'error', message: resultado.message });
      return;
    }

    res.json({ status: 'success', data: serializarLista(resultado.lista) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al actualizar lista' });
  }
};

type CompletarResultado =
  | { kind: 'not_found' }
  | { kind: 'bad_request'; message: string }
  | { kind: 'ok'; lista: Prisma.lista_comprasGetPayload<Record<string, never>> };

export const completarLista = async (req: LegacyUserRequest, res: Response): Promise<void> => {
  try {
    const id = parseListaId(req.params?.id);
    if (id === null) {
      res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
      return;
    }

    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<
      string,
      unknown
    >;
    const fechaVencRaw = body.fecha_venc;
    const usuarioId = req.usuario?.id_usuario ?? req.user?.id ?? null;

    const resultado = await prisma.$transaction<CompletarResultado>(async (tx) => {
      // FOR UPDATE en la tabla principal sin OUTER JOIN (compatible con PostgreSQL)
      await tx.$queryRaw`SELECT id_lista FROM "lista_compras" WHERE "id_lista" = ${id} FOR UPDATE`;

      const lista = await tx.lista_compras.findUnique({
        where: { id_lista: id },
      });

      if (!lista) {
        return { kind: 'not_found' };
      }

      if (lista.estado_lista === 'Completada') {
        return {
          kind: 'bad_request',
          message: 'La lista ya fue completada: los lotes ya fueron generados',
        };
      }

      const hoy = hoyVET();
      let fechaVencISO: string;
      if (fechaVencRaw !== undefined && fechaVencRaw !== null && fechaVencRaw !== '') {
        const normalizada = normalizarFechaISO(fechaVencRaw);
        if (!normalizada || normalizada < hoy) {
          return {
            kind: 'bad_request',
            message: 'La fecha de vencimiento debe ser válida y posterior o igual a hoy',
          };
        }
        fechaVencISO = normalizada;
      } else {
        fechaVencISO = sumarMesesISO(hoy, 6);
      }

      const detallesLista = await tx.detalle_lista_compras.findMany({
        where: { id_lista: lista.id_lista },
      });

      const now = new Date();
      const listaActualizada = await tx.lista_compras.update({
        where: { id_lista: lista.id_lista },
        data: {
          estado_lista: 'Completada',
          updated_at: now,
        },
      });

      const fechaIngresoDate = isoToUtcDate(hoy);
      const fechaVencDate = isoToUtcDate(fechaVencISO);
      const lotesToCreate: Prisma.lotes_ingredientesCreateManyInput[] = [];

      for (const detalle of detallesLista) {
        // Si cantidad_comprada está definida (incluyendo explícitamente 0), respetarla sin caer a sugerida
        const cantidad =
          detalle.cantidad_comprada != null
            ? parseFloat(String(detalle.cantidad_comprada))
            : parseFloat(String(detalle.cantidad_sugerida)) || 0;

        if (Number.isFinite(cantidad) && cantidad > 0) {
          const monedaRaw = (detalle as { moneda?: unknown }).moneda;
          const moneda: enum_lotes_moneda = monedaRaw === 'Bs' ? 'Bs' : 'USD';
          lotesToCreate.push({
            id_ingrediente: detalle.id_ingrediente,
            cantidad_actual: cantidad,
            cantidad_inicial: cantidad,
            fecha_ingreso: fechaIngresoDate,
            fecha_venc: fechaVencDate,
            precio_compra_unitario: decimalToNumber(detalle.precio_estimado_unitario),
            moneda,
            created_at: now,
            updated_at: now,
          });
        }
      }

      if (lotesToCreate.length > 0) {
        const lotesCreados = await tx.lotes_ingredientes.createManyAndReturn({
          data: lotesToCreate,
        });

        const origen =
          Array.isArray(lotesCreados) && lotesCreados.length > 0 ? lotesCreados : lotesToCreate;

        await tx.movimientos_inventario.createMany({
          data: origen.map((l) => ({
            id_ingrediente: l.id_ingrediente,
            id_lote: 'id_lote' in l && l.id_lote ? l.id_lote : null,
            id_pedido: null,
            tipo: 'compra',
            cantidad_delta: decimalToNumber(l.cantidad_inicial) ?? 0,
            stock_resultante: decimalToNumber(l.cantidad_actual) ?? 0,
            motivo: `Ingreso por lista de compras #${lista.id_lista}`,
            usuario_id: usuarioId,
            created_at: now,
            updated_at: now,
          })),
        });
      }

      return { kind: 'ok', lista: listaActualizada };
    });

    if (resultado.kind === 'not_found') {
      res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
      return;
    }
    if (resultado.kind === 'bad_request') {
      res.status(400).json({ status: 'error', message: resultado.message });
      return;
    }

    res.json({ status: 'success', data: serializarListaBase(resultado.lista) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al completar lista' });
  }
};
