import prisma from '../config/prisma';

export interface AlertaVencimiento {
  id_lote: number;
  ingrediente: string;
  cantidad: number;
  unidad: string;
  fechaVencimiento: string;
  diasRestantes: number;
  criticidad: 'ALTA' | 'MEDIA';
}

export interface AlertaStockBajo {
  id_ingrediente: number;
  nombre: string;
  stockActual: number;
  stockMinimo: number;
  unidad: string;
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

const sumarDiasISO = (fechaISO: string, dias: number): string => {
  const fecha = new Date(`${fechaISO}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
};

const toDateOnly = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

const formatDateOnly = (valor: Date | string): string => {
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? '' : valor.toISOString().slice(0, 10);
  }
  return String(valor).slice(0, 10);
};

const decimalToNumber = (val: unknown): number => {
  if (val === null || val === undefined) return 0;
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

export const getAlertasVencimiento = async (): Promise<AlertaVencimiento[]> => {
  const hoy = hoyVET();
  const dentroDe7Dias = sumarDiasISO(hoy, 7);

  const lotesPorVencer = await prisma.lotes_ingredientes.findMany({
    where: {
      cantidad_actual: { gt: 0 },
      fecha_venc: {
        gte: toDateOnly(hoy),
        lte: toDateOnly(dentroDe7Dias),
      },
    },
    include: {
      ingredientes: true,
    },
    orderBy: {
      fecha_venc: 'asc',
    },
  });

  const hoyMs = new Date(`${hoy}T00:00:00Z`).getTime();

  return lotesPorVencer.map((lote) => {
    const vencISO = formatDateOnly(lote.fecha_venc);
    const diasRestantes = Math.round(
      (new Date(`${vencISO}T00:00:00Z`).getTime() - hoyMs) / (1000 * 60 * 60 * 24),
    );
    return {
      id_lote: lote.id_lote,
      ingrediente: lote.ingredientes?.nombre_ing || 'Desconocido',
      cantidad: decimalToNumber(lote.cantidad_actual),
      unidad: lote.ingredientes?.unidad_medida || '',
      fechaVencimiento: vencISO,
      diasRestantes,
      criticidad: diasRestantes <= 3 ? 'ALTA' : 'MEDIA',
    };
  });
};

export const getStockBajo = async (): Promise<AlertaStockBajo[]> => {
  const hoyDate = toDateOnly(hoyVET());

  const [ingredientes, agregados] = await Promise.all([
    prisma.ingredientes.findMany({
      select: {
        id_ingrediente: true,
        nombre_ing: true,
        stock_minimo: true,
        unidad_medida: true,
      },
    }),
    prisma.lotes_ingredientes.groupBy({
      by: ['id_ingrediente'],
      where: {
        cantidad_actual: { gt: 0 },
        fecha_venc: { gte: hoyDate },
      },
      _sum: {
        cantidad_actual: true,
      },
    }),
  ]);

  const stockMap = new Map<number, number>(
    agregados.map((a) => [Number(a.id_ingrediente), decimalToNumber(a._sum?.cantidad_actual)]),
  );

  const stockBajo: AlertaStockBajo[] = [];

  for (const ing of ingredientes) {
    const stockActual = stockMap.get(Number(ing.id_ingrediente)) ?? 0;
    const stockMinimo = decimalToNumber(ing.stock_minimo);

    if (stockActual <= stockMinimo) {
      stockBajo.push({
        id_ingrediente: ing.id_ingrediente,
        nombre: ing.nombre_ing,
        stockActual,
        stockMinimo,
        unidad: ing.unidad_medida,
      });
    }
  }

  return stockBajo;
};

const alertasService = {
  getAlertasVencimiento,
  getStockBajo,
};

export default alertasService;
