jest.mock('../src/config/prisma', () => {
  const prismaMock = {
    ingredientes: {
      findMany: jest.fn(),
    },
    lotes_ingredientes: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

const { Prisma } = require('@prisma/client');
const prisma = require('../src/config/prisma').default;
const AlertasService = require('../src/services/AlertasService');

const hoyVET = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const diasDesdeHoy = (delta) => {
  const d = new Date(`${hoyVET()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

describe('AlertasService - getStockBajo y getAlertasVencimiento (Prisma)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('getStockBajo excluye lotes vencidos y retorna ítems con tipos esperados', async () => {
    prisma.ingredientes.findMany.mockResolvedValue([
      {
        id_ingrediente: 1,
        nombre_ing: 'Harina',
        stock_minimo: new Prisma.Decimal('20.00'),
        unidad_medida: 'Kg',
      },
      {
        id_ingrediente: 2,
        nombre_ing: 'Azucar',
        stock_minimo: new Prisma.Decimal('10.00'),
        unidad_medida: 'Kg',
      },
      {
        id_ingrediente: 3,
        nombre_ing: 'Cacao',
        stock_minimo: new Prisma.Decimal('5.00'),
        unidad_medida: 'Kg',
      },
      {
        id_ingrediente: 4,
        nombre_ing: 'Vainilla',
        stock_minimo: new Prisma.Decimal('2.00'),
        unidad_medida: 'L',
      },
    ]);

    prisma.lotes_ingredientes.groupBy.mockResolvedValue([
      {
        id_ingrediente: 1,
        _sum: { cantidad_actual: new Prisma.Decimal('15.00') },
      },
      {
        id_ingrediente: 2,
        _sum: { cantidad_actual: new Prisma.Decimal('25.00') },
      },
    ]);

    const stockBajo = await AlertasService.getStockBajo();

    expect(prisma.lotes_ingredientes.groupBy).toHaveBeenCalledWith({
      by: ['id_ingrediente'],
      where: {
        cantidad_actual: { gt: 0 },
        fecha_venc: { gte: new Date(`${hoyVET()}T00:00:00.000Z`) },
      },
      _sum: {
        cantidad_actual: true,
      },
    });

    expect(stockBajo.length).toBe(3);

    const ids = stockBajo.map((item) => item.id_ingrediente).sort((a, b) => a - b);
    expect(ids).toEqual([1, 3, 4]);

    const harina = stockBajo.find((item) => item.id_ingrediente === 1);
    expect(harina.nombre).toBe('Harina');
    expect(harina.stockActual).toBe(15);
    expect(harina.stockMinimo).toBe(20);
    expect(harina.unidad).toBe('Kg');

    const cacao = stockBajo.find((item) => item.id_ingrediente === 3);
    expect(cacao.stockActual).toBe(0);

    const vainilla = stockBajo.find((item) => item.id_ingrediente === 4);
    expect(vainilla.stockActual).toBe(0);
  });

  test('getAlertasVencimiento incluye lotes que vencen HOY (diasRestantes 0, ALTA) y excluye ya vencidos o agotados', async () => {
    const hoy = hoyVET();
    const limite = diasDesdeHoy(7);

    prisma.lotes_ingredientes.findMany.mockResolvedValue([
      {
        id_lote: 2,
        id_ingrediente: 2,
        cantidad_actual: new Prisma.Decimal('25.00'),
        fecha_venc: new Date(`${hoy}T00:00:00.000Z`),
        ingredientes: {
          nombre_ing: 'Azucar',
          unidad_medida: 'Kg',
        },
      },
    ]);

    const alertas = await AlertasService.getAlertasVencimiento();

    expect(prisma.lotes_ingredientes.findMany).toHaveBeenCalledWith({
      where: {
        cantidad_actual: { gt: 0 },
        fecha_venc: {
          gte: new Date(`${hoy}T00:00:00.000Z`),
          lte: new Date(`${limite}T00:00:00.000Z`),
        },
      },
      include: {
        ingredientes: true,
      },
      orderBy: {
        fecha_venc: 'asc',
      },
    });

    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({
      id_lote: 2,
      ingrediente: 'Azucar',
      cantidad: 25,
      unidad: 'Kg',
      fechaVencimiento: hoy,
      diasRestantes: 0,
      criticidad: 'ALTA',
    });
  });

  test('getAlertasVencimiento asigna criticidad MEDIA cuando faltan más de 3 días', async () => {
    const fecha5Dias = diasDesdeHoy(5);
    prisma.lotes_ingredientes.findMany.mockResolvedValue([
      {
        id_lote: 9,
        id_ingrediente: 1,
        cantidad_actual: new Prisma.Decimal('10.50'),
        fecha_venc: new Date(`${fecha5Dias}T00:00:00.000Z`),
        ingredientes: {
          nombre_ing: 'Harina',
          unidad_medida: 'Kg',
        },
      },
    ]);

    const alertas = await AlertasService.getAlertasVencimiento();

    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toEqual({
      id_lote: 9,
      ingrediente: 'Harina',
      cantidad: 10.5,
      unidad: 'Kg',
      fechaVencimiento: fecha5Dias,
      diasRestantes: 5,
      criticidad: 'MEDIA',
    });
  });
});
