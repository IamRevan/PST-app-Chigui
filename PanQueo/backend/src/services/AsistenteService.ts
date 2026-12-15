import prisma from '../config/prisma';
import { hoyVET, obtenerTasaVigente } from './TasaCambioService';

export interface PrediccionCompraItem {
  ingrediente: string;
  stockActual: number;
  stockMinimo: number;
  consumoPromedioDiario: number;
  sugeridoComprar: number;
  critico: boolean;
}

export interface AnomaliaMerma {
  tipo: 'MERMA_EXCESIVA';
  mensaje: string;
  diferencia: number;
  fecha: string;
}

export interface SugerenciaPreciosResultado {
  costoProduccion: { USD: number; Bs: number };
  precioMinimoRecomendado: { USD: number; Bs: number };
  precioSugerido: { USD: number; Bs: number };
  margenMinimo: string;
  tasaCambioUsada: number | null;
}

const DIAS_VENTANA = 30;
const MS_POR_DIA = 1000 * 60 * 60 * 24;

const redondear2 = (n: number): number => Math.round(n * 100) / 100;

const aFechaDate = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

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

export const predecirCompra = async (): Promise<PrediccionCompraItem[]> => {
  const ingredientes = await prisma.ingredientes.findMany();
  if (!ingredientes || ingredientes.length === 0) {
    return [];
  }

  const hoyDate = aFechaDate(hoyVET());
  const ahoraMs = Date.now();
  const desde = new Date(ahoraMs - DIAS_VENTANA * MS_POR_DIA);

  // Stock útil NO vencido por ingrediente
  const stockGrouped = await prisma.lotes_ingredientes.groupBy({
    by: ['id_ingrediente'],
    where: {
      cantidad_actual: { gt: 0 },
      fecha_venc: { gte: hoyDate },
    },
    _sum: { cantidad_actual: true },
  });

  const stockMap = new Map<number, number>();
  for (const item of stockGrouped) {
    stockMap.set(Number(item.id_ingrediente), decimalToNumber(item._sum.cantidad_actual));
  }

  // Consumo real de los últimos 30 días desde consumos_lote
  const consumoGrouped = await prisma.consumos_lote.groupBy({
    by: ['id_ingrediente'],
    where: {
      created_at: { gte: desde },
    },
    _sum: { cantidad_consumida: true },
    _min: { created_at: true },
  });

  const consumoMap = new Map<number, number>();
  for (const item of consumoGrouped) {
    const total = decimalToNumber(item._sum.cantidad_consumida);
    const primer = item._min.created_at;
    const diasReales = primer
      ? Math.min(DIAS_VENTANA, Math.max(1, Math.round((ahoraMs - new Date(primer).getTime()) / MS_POR_DIA)))
      : DIAS_VENTANA;
    consumoMap.set(Number(item.id_ingrediente), redondear2(total / diasReales));
  }

  const predicciones: PrediccionCompraItem[] = [];
  for (const ing of ingredientes) {
    const stockActual = redondear2(stockMap.get(Number(ing.id_ingrediente)) || 0);
    const consumoPromedio = consumoMap.get(Number(ing.id_ingrediente)) || 0;
    const stockMinimo = decimalToNumber(ing.stock_minimo);
    const sugerido = Math.max(0, consumoPromedio * 7 - stockActual);

    if (sugerido > 0 || stockActual <= stockMinimo) {
      predicciones.push({
        ingrediente: ing.nombre_ing,
        stockActual,
        stockMinimo,
        consumoPromedioDiario: consumoPromedio,
        sugeridoComprar: redondear2(sugerido),
        critico: stockActual <= stockMinimo,
      });
    }
  }

  return predicciones.sort((a, b) => Number(b.critico) - Number(a.critico));
};

export const detectarAnomalias = async (
  recetaId: number | string,
  cantidadRealUsada: number | string,
  ingredienteId: number | string,
): Promise<AnomaliaMerma | null> => {
  const cantidadReal = parseFloat(String(cantidadRealUsada));
  if (!Number.isFinite(cantidadReal) || cantidadReal < 0) return null;

  const idReceta = Number(recetaId);
  const idIngrediente = Number(ingredienteId);
  if (!Number.isInteger(idReceta) || idReceta <= 0 || !Number.isInteger(idIngrediente) || idIngrediente <= 0) {
    return null;
  }

  const recetaIng = await prisma.receta_ingredientes.findFirst({
    where: { id_receta: idReceta, id_ingrediente: idIngrediente },
  });
  if (!recetaIng) return null;

  const cantidadTeorica = decimalToNumber(recetaIng.cantidad_requerida);
  if (!Number.isFinite(cantidadTeorica) || cantidadTeorica <= 0) return null;

  const diferencia = ((cantidadReal - cantidadTeorica) / cantidadTeorica) * 100;

  if (diferencia > 20) {
    return {
      tipo: 'MERMA_EXCESIVA',
      mensaje: `Consumo real excede en ${diferencia.toFixed(1)}% la cantidad teórica`,
      diferencia,
      fecha: new Date().toISOString(),
    };
  }

  return null;
};

export const sugerirPrecios = async (
  idReceta: number | string,
): Promise<SugerenciaPreciosResultado> => {
  const recetaId = Number(idReceta);
  const recetaIngs =
    Number.isInteger(recetaId) && recetaId > 0
      ? await prisma.receta_ingredientes.findMany({
          where: { id_receta: recetaId },
          include: { ingredientes: true },
        })
      : [];

  const tasaReg = await obtenerTasaVigente();
  const tasaUsdVal = decimalToNullableNumber(tasaReg?.valor_bs_por_usd);
  const tasaUsd = tasaUsdVal !== null && tasaUsdVal > 0 ? tasaUsdVal : null;
  const tasaEurVal = decimalToNullableNumber(tasaReg?.valor_bs_por_eur);
  const tasaEur = tasaEurVal !== null && tasaEurVal > 0 ? tasaEurVal : null;

  let costoEnUsd = 0;

  if (recetaIngs.length > 0) {
    const ingredientIds = recetaIngs.map((ri) => ri.id_ingrediente);
    const lotes = await prisma.lotes_ingredientes.findMany({
      where: {
        id_ingrediente: { in: ingredientIds },
      },
      orderBy: [{ fecha_ingreso: 'desc' }, { id_lote: 'desc' }],
    });

    const ultimosLotesMap = new Map<number, (typeof lotes)[number]>();
    for (const lote of lotes) {
      if (!ultimosLotesMap.has(lote.id_ingrediente)) {
        ultimosLotesMap.set(lote.id_ingrediente, lote);
      }
    }

    for (const ri of recetaIngs) {
      const ultimoLote = ultimosLotesMap.get(ri.id_ingrediente);
      if (ultimoLote && ultimoLote.precio_compra_unitario != null) {
        const precioUnitario = decimalToNullableNumber(ultimoLote.precio_compra_unitario);
        const cantidad = decimalToNullableNumber(ri.cantidad_requerida);
        if (precioUnitario !== null && cantidad !== null) {
          const precioUsd = convertirAUsd(precioUnitario, ultimoLote.moneda || 'USD', tasaUsd, tasaEur);
          costoEnUsd += cantidad * precioUsd;
        }
      }
    }
  }

  const costoEnBs = tasaUsd ? costoEnUsd * tasaUsd : 0;
  const precioMinimoUsd = costoEnUsd * 1.2;
  const precioSugeridoUsd = costoEnUsd * 1.35;
  const precioMinimoBs = costoEnBs * 1.2;
  const precioSugeridoBs = costoEnBs * 1.35;

  return {
    costoProduccion: {
      USD: redondear2(costoEnUsd),
      Bs: redondear2(costoEnBs),
    },
    precioMinimoRecomendado: {
      USD: redondear2(precioMinimoUsd),
      Bs: redondear2(precioMinimoBs),
    },
    precioSugerido: {
      USD: redondear2(precioSugeridoUsd),
      Bs: redondear2(precioSugeridoBs),
    },
    margenMinimo: '20%',
    tasaCambioUsada: tasaUsd,
  };
};

const AsistenteService = {
  predecirCompra,
  detectarAnomalias,
  sugerirPrecios,
};

export default AsistenteService;
