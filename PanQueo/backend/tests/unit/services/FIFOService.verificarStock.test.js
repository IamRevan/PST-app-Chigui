jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    receta_ingredientes: {
      findMany: jest.fn(),
    },
    lotes_ingredientes: {
      groupBy: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

const prisma = require('../../../src/config/prisma').default;
const FIFOService = require('../../../src/services/FIFOService');

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('FIFOService.verificarStockSuficiente y verificarStockMultiReceta (Prisma)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('debe retornar suficiente: true y detalles vacíos si la receta no tiene ingredientes', async () => {
    prisma.receta_ingredientes.findMany.mockResolvedValue([]);

    const res = await FIFOService.verificarStockSuficiente(999);
    expect(res).toEqual({
      suficiente: true,
      detalles: [],
    });
    expect(prisma.lotes_ingredientes.groupBy).not.toHaveBeenCalled();
  });

  test('debe calcular correctamente el stock útil agrupado por ingrediente (excluyendo vencidos)', async () => {
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 1,
        id_ingrediente: 10,
        cantidad_requerida: makeDecimal(10.0),
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'kg' },
      },
      {
        id_receta: 1,
        id_ingrediente: 20,
        cantidad_requerida: makeDecimal(5.0),
        ingredientes: { nombre_ing: 'Azúcar', unidad_medida: 'kg' },
      },
    ]);
    prisma.lotes_ingredientes.groupBy.mockResolvedValue([
      { id_ingrediente: 10, _sum: { cantidad_actual: makeDecimal(15.0) } },
      { id_ingrediente: 20, _sum: { cantidad_actual: makeDecimal(2.0) } },
    ]);

    const res = await FIFOService.verificarStockSuficiente(1);

    expect(prisma.lotes_ingredientes.groupBy).toHaveBeenCalledWith({
      by: ['id_ingrediente'],
      where: {
        id_ingrediente: { in: [10, 20] },
        cantidad_actual: { gt: 0 },
        fecha_venc: { gte: expect.any(Date) },
      },
      _sum: { cantidad_actual: true },
    });
    expect(res.suficiente).toBe(false);
    expect(res.detalles).toHaveLength(2);
    expect(res.detalles).toEqual(expect.arrayContaining([
      { ingrediente: 'Harina', requerido: 10.0, disponible: 15.0, suficiente: true },
      { ingrediente: 'Azúcar', requerido: 5.0, disponible: 2.0, suficiente: false },
    ]));
  });

  test('debe evaluar disponible en 0 si un ingrediente de la receta no tiene lotes', async () => {
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 2,
        id_ingrediente: 30,
        cantidad_requerida: makeDecimal(1.0),
        ingredientes: { nombre_ing: 'Sal', unidad_medida: 'kg' },
      },
    ]);
    prisma.lotes_ingredientes.groupBy.mockResolvedValue([]);

    const res = await FIFOService.verificarStockSuficiente(2);

    expect(res.suficiente).toBe(false);
    expect(res.detalles[0]).toEqual({
      ingrediente: 'Sal',
      requerido: 1.0,
      disponible: 0,
      suficiente: false,
    });
  });

  test('verificarStockMultiReceta acumula ingredientes compartidos entre múltiples recetas', async () => {
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 1,
        id_ingrediente: 10,
        cantidad_requerida: makeDecimal(3),
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
      },
      {
        id_receta: 2,
        id_ingrediente: 10,
        cantidad_requerida: makeDecimal(2),
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
      },
    ]);
    // Stock útil: 8 Kg (cubre cada receta por separado, pero 2*3 + 2*2 = 10 Kg > 8 Kg!)
    prisma.lotes_ingredientes.groupBy.mockResolvedValue([
      { id_ingrediente: 10, _sum: { cantidad_actual: makeDecimal(8) } },
    ]);

    const res = await FIFOService.verificarStockMultiReceta([
      { id_receta: 1, cantidad: 2 },
      { id_receta: 2, cantidad: 2 },
    ]);

    expect(res.suficiente).toBe(false);
    expect(res.detalles).toHaveLength(1);
    expect(res.detalles[0]).toMatchObject({
      ingrediente: 'Harina',
      requerido: 10,
      disponible: 8,
      suficiente: false,
    });
  });
});
