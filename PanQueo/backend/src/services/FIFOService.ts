import { Prisma } from '@prisma/client';
import prisma from '../config/prisma';

type DbClient = Prisma.TransactionClient | typeof prisma;

export interface LineaRecetaInput {
  id_receta: number | string;
  cantidad?: number | string | null;
}

export interface RequerimientoIngrediente {
  cantidad: number;
  nombre: string;
  unidad: string;
}

export interface AgregarRequerimientosOptions {
  tx?: DbClient;
  transaction?: DbClient;
  strict?: boolean;
}

export interface ConsumirIngredientesOptions {
  tx?: DbClient;
  transaction?: DbClient;
  pedido?: {
    id_pedido: number;
    id_receta?: number | null;
    estado_entrega: string;
  };
  skipPedidoSave?: boolean;
  usuarioId?: number | null;
}

export interface RevertirConsumoOptions {
  tx?: DbClient;
  transaction?: DbClient;
  reintegrar?: boolean;
  motivo?: string;
  usuarioId?: number | null;
}

interface LoteFifoRow {
  id_lote: number;
  id_ingrediente: number;
  cantidad_actual: unknown;
  cantidad_inicial?: unknown;
}

const ESTADO_FROM_PRISMA: Record<string, string> = {
  Por_Preparar: 'Por Preparar',
  En_Cocina: 'En Cocina',
};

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

const toDateOnly = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

const redondear2 = (n: number): number => Math.round(n * 100) / 100;

const decimalToNumber = (val: unknown): number => {
  if (val === null || val === undefined || val === '') return 0;
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (
    typeof val === 'object' &&
    val !== null &&
    'toNumber' in val &&
    typeof (val as { toNumber: unknown }).toNumber === 'function'
  ) {
    const n = (val as { toNumber: () => number }).toNumber();
    return Number.isFinite(n) ? n : 0;
  }
  const parsed = parseFloat(String(val));
  return Number.isFinite(parsed) ? parsed : 0;
};

const decimalToNullableNumber = (val: unknown): number | null => {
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

const formatEstadoEntrega = (estado: unknown): string => {
  if (typeof estado !== 'string') return String(estado ?? '');
  return ESTADO_FROM_PRISMA[estado] ?? estado;
};

/**
 * Agrega los requerimientos de ingredientes para una lista de líneas [{ id_receta, cantidad }].
 */
export const agregarRequerimientosDeLineas = async (
  lineas: LineaRecetaInput[],
  options: AgregarRequerimientosOptions = {},
): Promise<Map<number, RequerimientoIngrediente>> => {
  if (!Array.isArray(lineas) || lineas.length === 0) {
    return new Map();
  }

  const db = options.tx ?? options.transaction ?? prisma;
  const strict = Boolean(options.strict);

  const recetaIds = [...new Set(lineas.map((l) => Number(l.id_receta)))];
  const recetaIngredientes = await db.receta_ingredientes.findMany({
    where: { id_receta: { in: recetaIds } },
    include: { ingredientes: true },
  });

  if (strict && recetaIngredientes.length === 0) {
    throw new Error('Las recetas del pedido no tienen ingredientes registrados');
  }

  // Agregación: el mismo ingrediente puede venir de varias recetas en el pedido
  const requerimientos = new Map<number, RequerimientoIngrediente>();
  for (const linea of lineas) {
    const idReceta = Number(linea.id_receta);
    const cantidadLinea = parseFloat(String(linea.cantidad));
    const mult = Number.isFinite(cantidadLinea) && cantidadLinea > 0 ? cantidadLinea : 1;
    const ingredientesReceta = recetaIngredientes.filter((ri) => Number(ri.id_receta) === idReceta);

    if (strict && ingredientesReceta.length === 0) {
      throw new Error(`La receta ID ${idReceta} no tiene ingredientes registrados`);
    }

    for (const ri of ingredientesReceta) {
      const necesita = redondear2(decimalToNumber(ri.cantidad_requerida) * mult);
      const actual = requerimientos.get(ri.id_ingrediente) || {
        cantidad: 0,
        nombre: ri.ingredientes?.nombre_ing || `ID ${ri.id_ingrediente}`,
        unidad: ri.ingredientes?.unidad_medida || '',
      };
      actual.cantidad = redondear2(actual.cantidad + necesita);
      requerimientos.set(ri.id_ingrediente, actual);
    }
  }

  return requerimientos;
};

/**
 * Construye el requerimiento agregado de ingredientes de un pedido.
 * Fuente de verdad: pedido_detalles (multi-receta, con cantidad por receta).
 * Fallback legacy: pedido.id_receta único con cantidad 1.
 */
export const construirRequerimientos = async (
  idPedido: number,
  tx: DbClient = prisma,
): Promise<Map<number, RequerimientoIngrediente>> => {
  const detalles = await tx.pedido_detalles.findMany({
    where: { id_pedido: idPedido },
  });

  let lineas: LineaRecetaInput[];
  if (detalles.length > 0) {
    lineas = detalles.map((d) => ({
      id_receta: d.id_receta,
      cantidad: decimalToNumber(d.cantidad) || 1,
    }));
  } else {
    const pedido = await tx.pedidos.findUnique({
      where: { id_pedido: idPedido },
    });
    if (!pedido || !pedido.id_receta) {
      throw new Error('El pedido no tiene recetas asociadas');
    }
    lineas = [{ id_receta: pedido.id_receta, cantidad: 1 }];
  }

  return agregarRequerimientosDeLineas(lineas, { tx, strict: true });
};

const ejecutarConsumoEnTx = async (
  tx: DbClient,
  idPedido: number,
  options: ConsumirIngredientesOptions,
): Promise<{ success: true; message: string }> => {
  let pedido = options.pedido;
  if (!pedido) {
    await tx.$queryRaw`SELECT id_pedido FROM "pedidos" WHERE "id_pedido" = ${idPedido} FOR UPDATE`;
    pedido = (await tx.pedidos.findUnique({
      where: { id_pedido: idPedido },
    })) ?? undefined;
  }
  if (!pedido) throw new Error('Pedido no encontrado');

  // Idempotencia real: verifica tanto estado como registros existentes en consumos_lote
  const consumosExistentes = await tx.consumos_lote.count({
    where: { id_pedido: idPedido },
  });
  const estadoActual = formatEstadoEntrega(pedido.estado_entrega);
  if (estadoActual === 'En Cocina' || consumosExistentes > 0) {
    throw new Error('El pedido ya fue procesado a "En Cocina": el descuento de inventario ya se realizó');
  }
  if (estadoActual !== 'Por Preparar') {
    throw new Error(`No se puede descontar inventario de un pedido en estado "${estadoActual}"`);
  }

  const requerimientos = await construirRequerimientos(idPedido, tx);
  const ingredientIds = [...requerimientos.keys()];
  const hoy = hoyVET();

  // Solo lotes útiles NO vencidos (fecha_venc >= hoyVET), con bloqueo pesimista
  const todosLosLotes =
    ingredientIds.length > 0
      ? await tx.$queryRaw<LoteFifoRow[]>(Prisma.sql`
          SELECT id_lote, id_ingrediente, cantidad_actual
          FROM "lotes_ingredientes"
          WHERE "id_ingrediente" IN (${Prisma.join(ingredientIds)})
            AND "cantidad_actual" > 0
            AND "fecha_venc" >= ${hoy}::date
          ORDER BY "fecha_venc" ASC, "id_lote" ASC
          FOR UPDATE
        `)
      : [];

  const lotesMap = new Map<number, Array<{ id_lote: number; id_ingrediente: number; cantidad_actual: number }>>();
  for (const lote of todosLosLotes) {
    const idIng = Number(lote.id_ingrediente);
    if (!lotesMap.has(idIng)) {
      lotesMap.set(idIng, []);
    }
    lotesMap.get(idIng)!.push({
      id_lote: Number(lote.id_lote),
      id_ingrediente: idIng,
      cantidad_actual: decimalToNumber(lote.cantidad_actual),
    });
  }

  // 1. Validar stock útil suficiente para todos los ingredientes
  for (const [idIngrediente, req] of requerimientos.entries()) {
    const lotes = lotesMap.get(idIngrediente) || [];
    const stockTotal = redondear2(lotes.reduce((sum, l) => sum + l.cantidad_actual, 0));

    if (stockTotal < req.cantidad) {
      throw new Error(
        `Stock insuficiente para ${req.nombre}. ` +
          `Requerido: ${req.cantidad}, Disponible: ${stockTotal}`,
      );
    }
  }

  // 2. Descontar en memoria redondeando en cada paso para evitar residuos < 0.01
  const now = new Date();
  const lotesModificados: Array<{ id_lote: number; cantidad_actual: number }> = [];
  const consumosParaLog: Prisma.consumos_loteCreateManyInput[] = [];
  const movimientosParaLog: Prisma.movimientos_inventarioCreateManyInput[] = [];

  for (const [idIngrediente, req] of requerimientos.entries()) {
    let cantidadRequerida = redondear2(req.cantidad);
    const lotes = lotesMap.get(idIngrediente) || [];

    for (const lote of lotes) {
      if (cantidadRequerida <= 0) break;

      const disponible = redondear2(lote.cantidad_actual);
      if (disponible <= 0) continue;

      let consumido: number;
      if (disponible >= cantidadRequerida) {
        lote.cantidad_actual = redondear2(disponible - cantidadRequerida);
        consumido = cantidadRequerida;
        cantidadRequerida = 0;
      } else {
        lote.cantidad_actual = 0;
        consumido = disponible;
        cantidadRequerida = redondear2(cantidadRequerida - disponible);
      }

      const consumidoRedondeado = redondear2(consumido);
      if (consumidoRedondeado <= 0) continue;

      lotesModificados.push({
        id_lote: lote.id_lote,
        cantidad_actual: lote.cantidad_actual,
      });
      consumosParaLog.push({
        id_pedido: idPedido,
        id_lote: lote.id_lote,
        id_ingrediente: lote.id_ingrediente,
        cantidad_consumida: consumidoRedondeado,
        created_at: now,
        updated_at: now,
      });
      movimientosParaLog.push({
        id_ingrediente: lote.id_ingrediente,
        id_lote: lote.id_lote,
        id_pedido: idPedido,
        tipo: 'consumo_pedido',
        cantidad_delta: -consumidoRedondeado,
        stock_resultante: lote.cantidad_actual,
        motivo: `Consumo FIFO pedido #${idPedido}`,
        usuario_id: options.usuarioId ?? null,
        created_at: now,
        updated_at: now,
      });
    }
  }

  // 3. Guardar lotes modificados secuencialmente en la misma transacción
  for (const mod of lotesModificados) {
    await tx.lotes_ingredientes.update({
      where: { id_lote: mod.id_lote },
      data: {
        cantidad_actual: mod.cantidad_actual,
        updated_at: now,
      },
    });
  }
  if (consumosParaLog.length > 0) {
    await tx.consumos_lote.createMany({ data: consumosParaLog });
  }
  if (movimientosParaLog.length > 0) {
    await tx.movimientos_inventario.createMany({ data: movimientosParaLog });
  }

  // 4. Actualizar estado del pedido (sin doble UPDATE si el caller guarda la misma instancia)
  if (!options.skipPedidoSave) {
    await tx.pedidos.update({
      where: { id_pedido: idPedido },
      data: {
        estado_entrega: 'En_Cocina',
        updated_at: now,
      },
    });
  }

  return { success: true, message: 'Ingredientes consumidos correctamente' };
};

/**
 * Implementa FEFO (FIFO por vencimiento) para consumir ingredientes de lotes NO vencidos.
 * Bloquea pedido y lotes con FOR UPDATE en PostgreSQL para evitar condiciones de carrera.
 * Idempotente vía estado del pedido + verificación real en `consumos_lote`.
 */
export const consumirIngredientes = async (
  idPedido: number,
  options: ConsumirIngredientesOptions = {},
): Promise<{ success: true; message: string }> => {
  const externalTx = options.tx ?? options.transaction;
  if (externalTx) {
    return ejecutarConsumoEnTx(externalTx, idPedido, options);
  }
  return prisma.$transaction((tx) => ejecutarConsumoEnTx(tx, idPedido, options));
};

/**
 * Revierte los consumos FIFO de un pedido al cancelarlo, o registra merma de producción.
 */
export const revertirConsumoPedido = async (
  idPedido: number,
  options: RevertirConsumoOptions = {},
): Promise<{ reintegrado: boolean; lotes_afectados: number }> => {
  const db = options.tx ?? options.transaction ?? prisma;
  const reintegrar = options.reintegrar !== false;
  const motivo = options.motivo ?? '';
  const usuarioId = options.usuarioId ?? null;

  const consumos = await db.consumos_lote.findMany({
    where: { id_pedido: idPedido },
  });

  if (consumos.length === 0) {
    return { reintegrado: false, lotes_afectados: 0 };
  }

  const now = new Date();
  const movimientos: Prisma.movimientos_inventarioCreateManyInput[] = [];
  const lotesAfectados = new Set<number>();

  if (reintegrar) {
    for (const consumo of consumos) {
      const cantidad = redondear2(decimalToNumber(consumo.cantidad_consumida));
      if (cantidad <= 0) continue;

      const lotes = await db.$queryRaw<LoteFifoRow[]>(Prisma.sql`
        SELECT id_lote, id_ingrediente, cantidad_actual, cantidad_inicial
        FROM "lotes_ingredientes"
        WHERE "id_lote" = ${consumo.id_lote}
        FOR UPDATE
      `);
      const lote = lotes[0];
      if (!lote) continue;

      const maxInicial = decimalToNullableNumber(lote.cantidad_inicial);
      const stockActual = decimalToNumber(lote.cantidad_actual);
      const stockSumado = redondear2(stockActual + cantidad);
      const nuevoStock = maxInicial !== null ? Math.min(maxInicial, stockSumado) : stockSumado;

      await db.lotes_ingredientes.update({
        where: { id_lote: Number(lote.id_lote) },
        data: {
          cantidad_actual: nuevoStock,
          updated_at: now,
        },
      });
      lotesAfectados.add(Number(lote.id_lote));

      movimientos.push({
        id_ingrediente: consumo.id_ingrediente,
        id_lote: Number(lote.id_lote),
        id_pedido: idPedido,
        tipo: 'reversa_cancelacion',
        cantidad_delta: cantidad,
        stock_resultante: nuevoStock,
        motivo: motivo || `Cancelacion de pedido #${idPedido} (reintegro FIFO)`,
        usuario_id: usuarioId,
        created_at: now,
        updated_at: now,
      });
    }

    if (movimientos.length > 0) {
      await db.movimientos_inventario.createMany({ data: movimientos });
    }
    return { reintegrado: true, lotes_afectados: lotesAfectados.size };
  }

  for (const consumo of consumos) {
    movimientos.push({
      id_ingrediente: consumo.id_ingrediente,
      id_lote: consumo.id_lote,
      id_pedido: idPedido,
      tipo: 'merma_produccion',
      cantidad_delta: 0,
      stock_resultante: null,
      motivo: motivo || `Cancelacion de pedido #${idPedido} registrada como merma de produccion`,
      usuario_id: usuarioId,
      created_at: now,
      updated_at: now,
    });
  }

  if (movimientos.length > 0) {
    await db.movimientos_inventario.createMany({ data: movimientos });
  }
  return { reintegrado: false, lotes_afectados: 0 };
};

/**
 * Verifica stock útil NO vencido acumulando ingredientes compartidos entre múltiples recetas.
 */
export const verificarStockMultiReceta = async (
  items: LineaRecetaInput[],
): Promise<{
  suficiente: boolean;
  detalles: Array<{
    id_ingrediente: number;
    ingrediente: string;
    unidad: string;
    requerido: number;
    disponible: number;
    suficiente: boolean;
  }>;
}> => {
  const requerimientos = await agregarRequerimientosDeLineas(items, { strict: false });

  if (requerimientos.size === 0) {
    return { suficiente: true, detalles: [] };
  }

  const ingredientIds = [...requerimientos.keys()];
  const hoyDate = toDateOnly(hoyVET());

  const stockTotales = await prisma.lotes_ingredientes.groupBy({
    by: ['id_ingrediente'],
    where: {
      id_ingrediente: { in: ingredientIds },
      cantidad_actual: { gt: 0 },
      fecha_venc: { gte: hoyDate },
    },
    _sum: {
      cantidad_actual: true,
    },
  });

  const stockMap = new Map<number, number>();
  for (const item of stockTotales) {
    stockMap.set(
      Number(item.id_ingrediente),
      redondear2(decimalToNumber(item._sum?.cantidad_actual)),
    );
  }

  const detalles: Array<{
    id_ingrediente: number;
    ingrediente: string;
    unidad: string;
    requerido: number;
    disponible: number;
    suficiente: boolean;
  }> = [];
  for (const [idIngrediente, req] of requerimientos.entries()) {
    const stockDisponible = stockMap.get(Number(idIngrediente)) || 0;
    detalles.push({
      id_ingrediente: idIngrediente,
      ingrediente: req.nombre,
      unidad: req.unidad,
      requerido: req.cantidad,
      disponible: stockDisponible,
      suficiente: stockDisponible >= req.cantidad,
    });
  }

  return {
    suficiente: detalles.every((d) => d.suficiente),
    detalles,
  };
};

export const verificarStockSuficiente = async (
  idReceta: number,
): Promise<{
  suficiente: boolean;
  detalles: Array<{
    ingrediente: string;
    requerido: number;
    disponible: number;
    suficiente: boolean;
  }>;
}> => {
  const resultado = await verificarStockMultiReceta([{ id_receta: idReceta, cantidad: 1 }]);
  return {
    suficiente: resultado.suficiente,
    detalles: resultado.detalles.map(({ ingrediente, requerido, disponible, suficiente }) => ({
      ingrediente,
      requerido,
      disponible,
      suficiente,
    })),
  };
};

const fifoService = {
  agregarRequerimientosDeLineas,
  construirRequerimientos,
  consumirIngredientes,
  revertirConsumoPedido,
  verificarStockMultiReceta,
  verificarStockSuficiente,
};

export default fifoService;
