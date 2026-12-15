import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import prisma from '../config/prisma';
import { hoyVET, obtenerTasaVigente } from '../services/TasaCambioService';

const FIFOService = require('../services/FIFOService') as {
  agregarRequerimientosDeLineas: (
    lineas: Array<{ id_receta: number; cantidad: number }>,
    options?: { strict?: boolean },
  ) => Promise<Map<number, { cantidad: number; nombre: string; unidad: string }>>;
};

const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

const ESTADO_ENTREGA_MAP: Record<string, string> = {
  Por_Preparar: 'Por Preparar',
  En_Cocina: 'En Cocina',
};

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

const formatDateOnly = (value: Date | string | null | undefined): string | null => {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value.toISOString().slice(0, 10);
  }
  const texto = String(value).trim();
  if (!texto) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10);
  const parsed = new Date(texto);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
};

const aFechaDate = (valor: unknown): Date | null => {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor;
  }
  const texto = String(valor).trim();
  if (!texto) return null;
  if (FECHA_ISO_RE.test(texto)) {
    const d = new Date(`${texto}T00:00:00.000Z`);
    if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== texto) return null;
    return d;
  }
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
};

const esFechaIsoValida = (fechaStr: string): boolean => {
  if (!FECHA_ISO_RE.test(fechaStr)) return false;
  const d = new Date(`${fechaStr}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === fechaStr;
};

const sumarDiasISO = (fechaISO: string, dias: number): string => {
  const d = new Date(`${fechaISO}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};

const fechaVETDe = (fecha: Date | string): string => hoyVET(new Date(fecha));

const mapEstadoEntrega = (estado: unknown): string => {
  if (typeof estado !== 'string') return String(estado ?? '');
  return ESTADO_ENTREGA_MAP[estado] ?? estado;
};

const convertirAUsd = (
  monto: number,
  moneda: string | null | undefined,
  tasaUsd: number | null,
  tasaEur: number | null,
): number => {
  if (moneda === 'Bs') {
    return tasaUsd && tasaUsd > 0 ? monto / tasaUsd : 0;
  }
  if (moneda === 'EUR') {
    return tasaUsd && tasaUsd > 0 && tasaEur && tasaEur > 0
      ? monto * (tasaEur / tasaUsd)
      : monto;
  }
  return monto;
};

const serializarRecetaBasica = <T extends { precio_sugerido?: unknown }>(receta: T) => ({
  ...receta,
  precio_sugerido: decimalToNullableNumber(receta.precio_sugerido),
});

export const produccion = async (req: Request, res: Response): Promise<void> => {
  try {
    const fechaInicioRaw = req.query?.fecha_inicio ? String(req.query.fecha_inicio).trim() : '';
    const fechaFinRaw = req.query?.fecha_fin ? String(req.query.fecha_fin).trim() : '';

    const where: Prisma.pedidosWhereInput = {
      estado_entrega: { in: ['Entregado', 'Listo', 'En_Cocina'] },
    };

    if (fechaInicioRaw || fechaFinRaw) {
      const fechaEntrega: Prisma.DateTimeFilter<'pedidos'> = {};
      if (fechaInicioRaw) {
        const d = aFechaDate(fechaInicioRaw);
        if (!d) {
          res.status(400).json({ status: 'error', message: 'Formato de fecha_inicio inválido (use YYYY-MM-DD)' });
          return;
        }
        fechaEntrega.gte = d;
      }
      if (fechaFinRaw) {
        const d = aFechaDate(fechaFinRaw);
        if (!d) {
          res.status(400).json({ status: 'error', message: 'Formato de fecha_fin inválido (use YYYY-MM-DD)' });
          return;
        }
        fechaEntrega.lte = d;
      }
      where.fecha_entrega = fechaEntrega;
    }

    const pedidosRaw = await prisma.pedidos.findMany({
      where,
      include: {
        recetas: true,
        pedido_detalles: {
          include: {
            recetas: true,
          },
        },
      },
      orderBy: { fecha_entrega: 'asc' },
    });

    const pedidos = pedidosRaw.map(({ recetas, pedido_detalles, ...rest }) => ({
      ...rest,
      fecha_pedido: formatDateOnly(rest.fecha_pedido),
      fecha_entrega: formatDateOnly(rest.fecha_entrega),
      costo_total: decimalToNumber(rest.costo_total),
      monto_abonado: decimalToNumber(rest.monto_abonado),
      estado_entrega: mapEstadoEntrega(rest.estado_entrega),
      Receta: recetas ? serializarRecetaBasica(recetas) : null,
      DetallePedidos: (pedido_detalles || []).map(({ recetas: detReceta, ...det }) => ({
        ...det,
        cantidad: decimalToNumber(det.cantidad),
        precio_unitario: decimalToNullableNumber(det.precio_unitario),
        Receta: detReceta ? serializarRecetaBasica(detReceta) : null,
      })),
    }));

    const totalProducido = pedidos.length;
    const producidosPorReceta: Record<string, number> = {};

    for (const p of pedidos) {
      const detalles = p.DetallePedidos || [];
      if (detalles.length > 0) {
        for (const d of detalles) {
          const nombre = d.Receta?.nombre_receta || 'Sin receta';
          const unidades = redondear2(d.cantidad || 1);
          producidosPorReceta[nombre] = redondear2((producidosPorReceta[nombre] || 0) + unidades);
        }
      } else {
        const nombre = p.Receta?.nombre_receta || 'Sin receta';
        producidosPorReceta[nombre] = (producidosPorReceta[nombre] || 0) + 1;
      }
    }

    res.json({
      status: 'success',
      data: {
        totalProducido,
        producidosPorReceta,
        pedidos,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de producción' });
  }
};

export const mermas = async (_req: Request, res: Response): Promise<void> => {
  try {
    const hoyDate = aFechaDate(hoyVET())!;
    const lotesVencidosRaw = await prisma.lotes_ingredientes.findMany({
      where: {
        fecha_venc: { lt: hoyDate },
        cantidad_actual: { gt: 0 },
      },
      include: { ingredientes: true },
      orderBy: { fecha_venc: 'desc' },
    });

    const lotesVencidos = lotesVencidosRaw.map(({ ingredientes: ing, ...l }) => ({
      ...l,
      cantidad_actual: decimalToNumber(l.cantidad_actual),
      cantidad_inicial: decimalToNumber(l.cantidad_inicial),
      fecha_ingreso: formatDateOnly(l.fecha_ingreso),
      fecha_venc: formatDateOnly(l.fecha_venc),
      precio_compra_unitario: decimalToNullableNumber(l.precio_compra_unitario),
      Ingrediente: ing
        ? {
            ...ing,
            stock_minimo: decimalToNumber(ing.stock_minimo),
          }
        : null,
    }));

    const requiereTasa = lotesVencidos.some((l) => {
      const moneda = String(l.moneda || '');
      return l.precio_compra_unitario !== null && (moneda === 'Bs' || moneda === 'EUR');
    });
    let tasaUsd: number | null = null;
    let tasaEur: number | null = null;

    if (requiereTasa) {
      const tasaReg = await obtenerTasaVigente();
      const usdVal = decimalToNullableNumber(tasaReg?.valor_bs_por_usd);
      const eurVal = decimalToNullableNumber(tasaReg?.valor_bs_por_eur);
      tasaUsd = usdVal !== null && usdVal > 0 ? usdVal : null;
      tasaEur = eurVal !== null && eurVal > 0 ? eurVal : null;
    }

    const mermaTotal = redondear2(
      lotesVencidos.reduce((sum, l) => sum + l.cantidad_actual, 0),
    );
    const mermaValorUsd = lotesVencidos.reduce((sum, l) => {
      if (l.precio_compra_unitario !== null) {
        const monto = l.cantidad_actual * l.precio_compra_unitario;
        return sum + convertirAUsd(monto, l.moneda || 'USD', tasaUsd, tasaEur);
      }
      return sum;
    }, 0);

    res.json({
      status: 'success',
      data: {
        totalLotesVencidos: lotesVencidos.length,
        mermaTotal,
        mermaValorEstimado: redondear2(mermaValorUsd),
        lotes: lotesVencidos,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de mermas' });
  }
};

export const trazabilidad = async (req: Request, res: Response): Promise<void> => {
  try {
    const ingrediente = req.query?.ingrediente;
    const pedido = req.query?.pedido;
    const limit = req.query?.limit ?? 50;

    const where: Prisma.consumos_loteWhereInput = {};
    if (ingrediente) where.id_ingrediente = Number(ingrediente);
    if (pedido) where.id_pedido = Number(pedido);

    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));

    const consumos = await prisma.consumos_lote.findMany({
      where,
      include: {
        ingredientes: true,
        lotes_ingredientes: true,
        pedidos: {
          select: {
            id_pedido: true,
            id_cliente: true,
            fecha_entrega: true,
          },
        },
      },
      orderBy: [{ created_at: 'desc' }, { id_consumo: 'desc' }],
      take: limitNum,
    });

    const claveOperacion = (c: (typeof consumos)[number]): string => {
      const fecha = c.created_at;
      const fechaStr = fecha instanceof Date ? fecha.toISOString() : String(fecha);
      return `${c.id_pedido ?? 'ajuste'}|${c.id_ingrediente}|${fechaStr}`;
    };

    const lotesDeSuPropiaOperacion = new Map<string, Set<number>>();
    for (const c of consumos) {
      const key = claveOperacion(c);
      if (!lotesDeSuPropiaOperacion.has(key)) {
        lotesDeSuPropiaOperacion.set(key, new Set());
      }
      lotesDeSuPropiaOperacion.get(key)!.add(c.id_lote);
    }

    type LoteRow = Awaited<ReturnType<typeof prisma.lotes_ingredientes.findMany>>[number];
    const lotesPorIngrediente = new Map<number, LoteRow[]>();
    const ultimaConsumoPorLote = new Map<number, number>();
    const ingredienteIds = [...new Set(consumos.map((c) => c.id_ingrediente))];

    if (ingredienteIds.length > 0) {
      const todosLosLotes = await prisma.lotes_ingredientes.findMany({
        where: { id_ingrediente: { in: ingredienteIds } },
        orderBy: { fecha_venc: 'asc' },
      });

      const lotesAgotadosIds: number[] = [];
      for (const lote of todosLosLotes) {
        if (!lotesPorIngrediente.has(lote.id_ingrediente)) {
          lotesPorIngrediente.set(lote.id_ingrediente, []);
        }
        lotesPorIngrediente.get(lote.id_ingrediente)!.push(lote);
        if (decimalToNumber(lote.cantidad_actual) <= 0) {
          lotesAgotadosIds.push(lote.id_lote);
        }
      }

      // Para lotes hoy en 0, solo tenían stock al momento de `c` si tuvieron algún consumo posterior a `c`
      if (lotesAgotadosIds.length > 0) {
        const ultimosConsumos = await prisma.consumos_lote.groupBy({
          by: ['id_lote'],
          where: { id_lote: { in: lotesAgotadosIds } },
          _max: { created_at: true },
        });
        for (const u of ultimosConsumos) {
          if (u._max.created_at) {
            ultimaConsumoPorLote.set(Number(u.id_lote), new Date(u._max.created_at).getTime());
          }
        }
      }
    }

    const registros = consumos.map((c) => {
      const fechaConsumo = c.created_at;
      const fechaConsumoMs = new Date(fechaConsumo).getTime();
      const fechaConsumoISO = fechaVETDe(fechaConsumo);
      const key = claveOperacion(c);
      const mismosDelPedido = lotesDeSuPropiaOperacion.get(key) || new Set<number>();
      const losLotes = lotesPorIngrediente.get(c.id_ingrediente) || [];
      const vencConsumido = formatDateOnly(c.lotes_ingredientes?.fecha_venc);

      const masAntiguosDisponibles = vencConsumido
        ? losLotes.filter((l) => {
            if (mismosDelPedido.has(l.id_lote) || l.id_lote === c.id_lote) return false;
            const vencLote = formatDateOnly(l.fecha_venc) || '';
            const ingresoLote = formatDateOnly(l.fecha_ingreso) || '';
            // Debe vencer antes que el consumido, NO estar ya vencido al consumo, y haber ingresado antes/ese día
            if (vencLote >= vencConsumido) return false;
            if (vencLote < fechaConsumoISO) return false;
            if (ingresoLote > fechaConsumoISO) return false;
            // Debe haber tenido stock disponible en el momento del consumo
            if (decimalToNumber(l.cantidad_actual) > 0) return true;
            const ultimoConsumoMs = ultimaConsumoPorLote.get(Number(l.id_lote));
            return Boolean(ultimoConsumoMs && ultimoConsumoMs > fechaConsumoMs);
          })
        : [];

      return {
        id_consumo: c.id_consumo,
        ingrediente: c.ingredientes?.nombre_ing || `ID ${c.id_ingrediente}`,
        cantidad_consumida: decimalToNumber(c.cantidad_consumida),
        lote: c.lotes_ingredientes
          ? {
              id_lote: c.lotes_ingredientes.id_lote,
              fecha_ingreso: formatDateOnly(c.lotes_ingredientes.fecha_ingreso),
              fecha_venc: formatDateOnly(c.lotes_ingredientes.fecha_venc),
            }
          : null,
        pedido: c.pedidos ? { id_pedido: c.pedidos.id_pedido } : null,
        fecha_consumo: fechaConsumo,
        fefo: masAntiguosDisponibles.length === 0,
        lotes_mas_antiguos_omitidos: masAntiguosDisponibles.map((l) => l.id_lote),
      };
    });

    const totalConsumido = registros.reduce((s, r) => s + r.cantidad_consumida, 0);
    const violacionesFEFO = registros.filter((r) => !r.fefo).length;

    res.json({
      status: 'success',
      data: {
        totalRegistros: registros.length,
        totalConsumido: redondear2(totalConsumido),
        violacionesFEFO,
        registros,
      },
    });
  } catch (error) {
    console.error('Error trazabilidad:', error);
    res.status(500).json({ status: 'error', message: 'Error al generar trazabilidad FEFO' });
  }
};

export const balancePedidos = async (_req: Request, res: Response): Promise<void> => {
  try {
    const pedidos = await prisma.pedidos.findMany({
      where: { estado_entrega: { not: 'Cancelado' } },
    });

    const totales = pedidos.reduce(
      (acc, p) => {
        acc.totalVentas += decimalToNumber(p.costo_total);
        acc.totalAbonado += decimalToNumber(p.monto_abonado);
        if (p.estado_pago === 'Pendiente') acc.pendientes++;
        else if (p.estado_pago === 'Abonado') acc.abonados++;
        else if (p.estado_pago === 'Pagado') acc.pagados++;
        return acc;
      },
      { totalVentas: 0, totalAbonado: 0, pendientes: 0, abonados: 0, pagados: 0 },
    );

    res.json({
      status: 'success',
      data: {
        ...totales,
        totalVentas: redondear2(totales.totalVentas),
        totalAbonado: redondear2(totales.totalAbonado),
        balancePendiente: redondear2(totales.totalVentas - totales.totalAbonado),
        totalPedidos: pedidos.length,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de balances' });
  }
};

export const cierreCaja = async (req: Request, res: Response): Promise<void> => {
  try {
    const fechaStr = req.query?.fecha ? String(req.query.fecha).trim() : hoyVET();
    if (!esFechaIsoValida(fechaStr)) {
      res.status(400).json({ status: 'error', message: 'Formato de fecha inválido (use YYYY-MM-DD)' });
      return;
    }

    // Día calendario en America/Caracas (UTC-04:00, sin horario de verano)
    const inicioDia = new Date(`${fechaStr}T00:00:00.000-04:00`);
    const finDia = new Date(`${fechaStr}T23:59:59.999-04:00`);

    const pagosRaw = await prisma.pagos_pedido.findMany({
      where: {
        fecha_pago: {
          gte: inicioDia,
          lte: finDia,
        },
      },
      include: {
        pedidos: {
          select: {
            id_pedido: true,
            costo_total: true,
            estado_pago: true,
            clientes: {
              select: {
                nombre: true,
                apellido: true,
              },
            },
          },
        },
        usuarios: {
          select: {
            nombre: true,
            apellido: true,
          },
        },
      },
      orderBy: [{ fecha_pago: 'asc' }, { id_pago: 'asc' }],
    });

    const pagos = pagosRaw.map(({ pedidos: ped, usuarios: usr, ...p }) => ({
      ...p,
      monto_usd: decimalToNumber(p.monto_usd),
      monto_original: decimalToNumber(p.monto_original),
      tasa_bcv_usada: decimalToNullableNumber(p.tasa_bcv_usada),
      Pedido: ped
        ? {
            id_pedido: ped.id_pedido,
            costo_total: decimalToNumber(ped.costo_total),
            estado_pago: ped.estado_pago,
            Cliente: ped.clientes ?? null,
          }
        : null,
      Usuario: usr ?? null,
    }));

    const agrupado = new Map<
      string,
      {
        metodo_pago: string;
        moneda: string;
        cantidad: number;
        total_original: number;
        total_usd: number;
      }
    >();
    let totalUsd = 0;

    for (const p of pagos) {
      const metodo = p.metodo_pago || 'Otro';
      const moneda = p.moneda || 'USD';
      const key = `${metodo}|${moneda}`;
      const montoOrig = p.monto_original;
      const montoUsd = p.monto_usd;
      totalUsd += montoUsd;

      const acc = agrupado.get(key) || {
        metodo_pago: metodo,
        moneda,
        cantidad: 0,
        total_original: 0,
        total_usd: 0,
      };
      acc.cantidad += 1;
      acc.total_original = redondear2(acc.total_original + montoOrig);
      acc.total_usd = redondear2(acc.total_usd + montoUsd);
      agrupado.set(key, acc);
    }

    totalUsd = redondear2(totalUsd);
    const tasaReg = await obtenerTasaVigente();
    const tasaUsdVal = decimalToNullableNumber(tasaReg?.valor_bs_por_usd);
    const tasaUsd = tasaUsdVal !== null && tasaUsdVal > 0 ? tasaUsdVal : null;
    const totalBsEstimado = tasaUsd ? redondear2(totalUsd * tasaUsd) : null;

    res.json({
      status: 'success',
      data: {
        fecha: fechaStr,
        cantidad_pagos: pagos.length,
        total_usd: totalUsd,
        total_bs_estimado: totalBsEstimado,
        tasa_bcv: tasaUsd,
        por_metodo: [...agrupado.values()],
        pagos,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar cierre de caja' });
  }
};

export const agendaProduccion = async (req: Request, res: Response): Promise<void> => {
  try {
    const hoy = hoyVET();
    const fechaInicio = req.query?.fecha_inicio ? String(req.query.fecha_inicio).trim() : hoy;
    const fechaFin = req.query?.fecha_fin ? String(req.query.fecha_fin).trim() : sumarDiasISO(hoy, 7);

    if (!esFechaIsoValida(fechaInicio) || !esFechaIsoValida(fechaFin)) {
      res.status(400).json({ status: 'error', message: 'Formato de fecha inválido (use YYYY-MM-DD)' });
      return;
    }

    const fechaInicioDate = aFechaDate(fechaInicio)!;
    const fechaFinDate = aFechaDate(fechaFin)!;

    const pedidos = await prisma.pedidos.findMany({
      where: {
        estado_entrega: { in: ['Por_Preparar', 'En_Cocina'] },
        fecha_entrega: {
          gte: fechaInicioDate,
          lte: fechaFinDate,
        },
      },
      include: {
        clientes: { select: { nombre: true, apellido: true } },
        recetas: { select: { id_receta: true, nombre_receta: true } },
        pedido_detalles: {
          include: {
            recetas: { select: { id_receta: true, nombre_receta: true } },
          },
        },
      },
      orderBy: [{ fecha_entrega: 'asc' }, { id_pedido: 'asc' }],
    });

    interface AgendaItem {
      nombre_receta: string;
      cantidad: number;
    }

    interface AgendaPedido {
      id_pedido: number;
      cliente: string;
      estado_entrega: string;
      costo_total: number;
      items: AgendaItem[];
    }

    const diasMap = new Map<string, { fecha: string; pedidos: AgendaPedido[] }>();
    const lineasTotales: Array<{ id_receta: number; cantidad: number }> = [];

    for (const p of pedidos) {
      const fecha = formatDateOnly(p.fecha_entrega) || '';
      if (!diasMap.has(fecha)) {
        diasMap.set(fecha, { fecha, pedidos: [] });
      }

      const detalles = p.pedido_detalles || [];
      const items: AgendaItem[] = [];
      if (detalles.length > 0) {
        for (const d of detalles) {
          const cantidad = redondear2(decimalToNumber(d.cantidad) || 1);
          items.push({
            nombre_receta: d.recetas?.nombre_receta || `Receta #${d.id_receta}`,
            cantidad,
          });
          if (d.id_receta) {
            lineasTotales.push({ id_receta: d.id_receta, cantidad });
          }
        }
      } else if (p.id_receta) {
        items.push({
          nombre_receta: p.recetas?.nombre_receta || `Receta #${p.id_receta}`,
          cantidad: 1,
        });
        lineasTotales.push({ id_receta: p.id_receta, cantidad: 1 });
      }

      const clienteNombre = p.clientes
        ? `${p.clientes.nombre || ''} ${p.clientes.apellido || ''}`.trim()
        : 'Sin cliente';

      diasMap.get(fecha)!.pedidos.push({
        id_pedido: p.id_pedido,
        cliente: clienteNombre,
        estado_entrega: mapEstadoEntrega(p.estado_entrega),
        costo_total: redondear2(decimalToNumber(p.costo_total)),
        items,
      });
    }

    const requerimientos = await FIFOService.agregarRequerimientosDeLineas(lineasTotales, { strict: false });
    const insumosConsolidados: Array<{
      id_ingrediente: number;
      nombre_ing: string;
      unidad_medida: string;
      requerido: number;
      disponible: number;
      faltante: number;
      suficiente: boolean;
    }> = [];

    if (requerimientos.size > 0) {
      const ingredientIds = [...requerimientos.keys()];
      const hoyDate = aFechaDate(hoy)!;
      const stockTotales = await prisma.lotes_ingredientes.groupBy({
        by: ['id_ingrediente'],
        where: {
          id_ingrediente: { in: ingredientIds },
          cantidad_actual: { gt: 0 },
          fecha_venc: { gte: hoyDate },
        },
        _sum: { cantidad_actual: true },
      });

      const stockMap = new Map<number, number>(
        stockTotales.map((s) => [Number(s.id_ingrediente), redondear2(decimalToNumber(s._sum.cantidad_actual))]),
      );

      for (const [idIngrediente, reqIng] of requerimientos.entries()) {
        const disponible = stockMap.get(Number(idIngrediente)) || 0;
        const faltante = redondear2(Math.max(0, reqIng.cantidad - disponible));
        insumosConsolidados.push({
          id_ingrediente: idIngrediente,
          nombre_ing: reqIng.nombre,
          unidad_medida: reqIng.unidad,
          requerido: reqIng.cantidad,
          disponible,
          faltante,
          suficiente: disponible >= reqIng.cantidad,
        });
      }
    }

    res.json({
      status: 'success',
      data: {
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        total_pedidos: pedidos.length,
        dias: [...diasMap.values()],
        insumos_consolidados: insumosConsolidados,
      },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar agenda de producción' });
  }
};

export default {
  produccion,
  mermas,
  trazabilidad,
  balancePedidos,
  cierreCaja,
  agendaProduccion,
};
