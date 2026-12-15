jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    pedidos: {
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    pedido_detalles: {
      findMany: jest.fn(),
    },
    receta_ingredientes: {
      findMany: jest.fn(),
    },
    consumos_lote: {
      count: jest.fn(),
      createMany: jest.fn(),
    },
    lotes_ingredientes: {
      update: jest.fn(),
    },
    movimientos_inventario: {
      createMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

const prisma = require('../../../src/config/prisma').default;
const fifoService = require('../../../src/services/FIFOService');

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('FIFOService - Pedidos multi-receta (pedido_detalles) e idempotencia (Prisma)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
  });

  it('agrega requerimientos cuando dos recetas del pedido comparten un ingrediente', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id_lote: 1, id_ingrediente: 10, cantidad_actual: makeDecimal(8) },
        { id_lote: 2, id_ingrediente: 10, cantidad_actual: makeDecimal(10) },
      ]);
    prisma.pedidos.findUnique.mockResolvedValue({
      id_pedido: 1,
      id_receta: null,
      estado_entrega: 'Por_Preparar',
    });
    prisma.consumos_lote.count.mockResolvedValue(0);
    prisma.pedido_detalles.findMany.mockResolvedValue([
      { id_pedido: 1, id_receta: 101, cantidad: makeDecimal(1) },
      { id_pedido: 1, id_receta: 102, cantidad: makeDecimal(1) },
    ]);
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 101,
        id_ingrediente: 10,
        cantidad_requerida: makeDecimal(10),
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
      },
      {
        id_receta: 102,
        id_ingrediente: 10,
        cantidad_requerida: makeDecimal(5),
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
      },
    ]);
    prisma.lotes_ingredientes.update.mockResolvedValue({});
    prisma.consumos_lote.createMany.mockResolvedValue({ count: 2 });
    prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 2 });
    prisma.pedidos.update.mockResolvedValue({ id_pedido: 1, estado_entrega: 'En_Cocina' });

    const res = await fifoService.consumirIngredientes(1);
    expect(res.success).toBe(true);

    expect(prisma.lotes_ingredientes.update).toHaveBeenNthCalledWith(1, {
      where: { id_lote: 1 },
      data: { cantidad_actual: 0, updated_at: expect.any(Date) },
    });
    expect(prisma.lotes_ingredientes.update).toHaveBeenNthCalledWith(2, {
      where: { id_lote: 2 },
      data: { cantidad_actual: 3, updated_at: expect.any(Date) },
    });
    expect(prisma.pedidos.update).toHaveBeenCalledWith({
      where: { id_pedido: 1 },
      data: { estado_entrega: 'En_Cocina', updated_at: expect.any(Date) },
    });
  });

  it('multiplica el requerimiento por la cantidad de cada detalle', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id_lote: 5, id_ingrediente: 20, cantidad_actual: makeDecimal(6) },
      ]);
    prisma.pedidos.findUnique.mockResolvedValue({
      id_pedido: 2,
      id_receta: 201,
      estado_entrega: 'Por_Preparar',
    });
    prisma.consumos_lote.count.mockResolvedValue(0);
    prisma.pedido_detalles.findMany.mockResolvedValue([
      { id_pedido: 2, id_receta: 201, cantidad: makeDecimal(2) },
    ]);
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 201,
        id_ingrediente: 20,
        cantidad_requerida: makeDecimal(2),
        ingredientes: { nombre_ing: 'Levadura', unidad_medida: 'Kg' },
      },
    ]);
    prisma.lotes_ingredientes.update.mockResolvedValue({});
    prisma.consumos_lote.createMany.mockResolvedValue({ count: 1 });
    prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 1 });
    prisma.pedidos.update.mockResolvedValue({ id_pedido: 2, estado_entrega: 'En_Cocina' });

    const res = await fifoService.consumirIngredientes(2);
    expect(res.success).toBe(true);

    expect(prisma.lotes_ingredientes.update).toHaveBeenCalledWith({
      where: { id_lote: 5 },
      data: { cantidad_actual: 2, updated_at: expect.any(Date) },
    });
  });

  it('no vuelve a consumir si el pedido ya esta En Cocina (idempotencia / Regla 1)', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([]);
    prisma.pedidos.findUnique.mockResolvedValue({
      id_pedido: 3,
      id_receta: 301,
      estado_entrega: 'En_Cocina',
    });
    prisma.consumos_lote.count.mockResolvedValue(1);

    await expect(fifoService.consumirIngredientes(3)).rejects.toThrow(
      'El pedido ya fue procesado a "En Cocina"',
    );

    expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
    expect(prisma.consumos_lote.createMany).not.toHaveBeenCalled();
  });

  it('lanza error 400-style si el stock total no cubre el requerimiento agregado (Regla 3)', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id_lote: 8, id_ingrediente: 40, cantidad_actual: makeDecimal(3) },
      ]);
    prisma.pedidos.findUnique.mockResolvedValue({
      id_pedido: 4,
      id_receta: 401,
      estado_entrega: 'Por_Preparar',
    });
    prisma.consumos_lote.count.mockResolvedValue(0);
    prisma.pedido_detalles.findMany.mockResolvedValue([
      { id_pedido: 4, id_receta: 401, cantidad: makeDecimal(3) },
    ]);
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 401,
        id_ingrediente: 40,
        cantidad_requerida: makeDecimal(2),
        ingredientes: { nombre_ing: 'Sal', unidad_medida: 'Kg' },
      },
    ]);

    await expect(fifoService.consumirIngredientes(4)).rejects.toThrow(
      'Stock insuficiente para Sal. Requerido: 6, Disponible: 3',
    );

    expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
    expect(prisma.pedidos.update).not.toHaveBeenCalled();
  });

  it('mantiene compatibilidad legacy: pedido con solo id_receta (sin detalles) consume cantidad 1', async () => {
    prisma.$queryRaw
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id_lote: 9, id_ingrediente: 50, cantidad_actual: makeDecimal(9) },
      ]);
    prisma.pedidos.findUnique.mockResolvedValue({
      id_pedido: 5,
      id_receta: 501,
      estado_entrega: 'Por_Preparar',
    });
    prisma.consumos_lote.count.mockResolvedValue(0);
    prisma.pedido_detalles.findMany.mockResolvedValue([]);
    prisma.receta_ingredientes.findMany.mockResolvedValue([
      {
        id_receta: 501,
        id_ingrediente: 50,
        cantidad_requerida: makeDecimal(4),
        ingredientes: { nombre_ing: 'Mantequilla', unidad_medida: 'Kg' },
      },
    ]);
    prisma.lotes_ingredientes.update.mockResolvedValue({});
    prisma.consumos_lote.createMany.mockResolvedValue({ count: 1 });
    prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 1 });
    prisma.pedidos.update.mockResolvedValue({ id_pedido: 5, estado_entrega: 'En_Cocina' });

    const res = await fifoService.consumirIngredientes(5);
    expect(res.success).toBe(true);

    expect(prisma.lotes_ingredientes.update).toHaveBeenCalledWith({
      where: { id_lote: 9 },
      data: { cantidad_actual: 5, updated_at: expect.any(Date) },
    });
  });
});
