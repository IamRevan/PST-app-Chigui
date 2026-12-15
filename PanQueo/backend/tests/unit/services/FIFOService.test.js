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
      groupBy: jest.fn(),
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

describe('FIFOService Unit Tests (Prisma)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
  });

  describe('consumirIngredientes', () => {
    it('should consume ingredients from non-expired lotes in FEFO order based on fecha_venc ASC', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { id_lote: 1, id_ingrediente: 10, cantidad_actual: makeDecimal(10) },
          { id_lote: 2, id_ingrediente: 10, cantidad_actual: makeDecimal(10) },
          { id_lote: 3, id_ingrediente: 20, cantidad_actual: makeDecimal(5) },
        ]);
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 1,
        id_receta: 100,
        estado_entrega: 'Por_Preparar',
      });
      prisma.consumos_lote.count.mockResolvedValue(0);
      prisma.pedido_detalles.findMany.mockResolvedValue([]);
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        {
          id_receta: 100,
          id_ingrediente: 10,
          cantidad_requerida: makeDecimal(15),
          ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
        },
        {
          id_receta: 100,
          id_ingrediente: 20,
          cantidad_requerida: makeDecimal(2),
          ingredientes: { nombre_ing: 'Levadura', unidad_medida: 'Kg' },
        },
      ]);
      prisma.lotes_ingredientes.update.mockResolvedValue({});
      prisma.consumos_lote.createMany.mockResolvedValue({ count: 3 });
      prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 3 });
      prisma.pedidos.update.mockResolvedValue({ id_pedido: 1, estado_entrega: 'En_Cocina' });

      const res = await fifoService.consumirIngredientes(1);
      expect(res.success).toBe(true);

      expect(prisma.lotes_ingredientes.update).toHaveBeenNthCalledWith(1, {
        where: { id_lote: 1 },
        data: { cantidad_actual: 0, updated_at: expect.any(Date) },
      });
      expect(prisma.lotes_ingredientes.update).toHaveBeenNthCalledWith(2, {
        where: { id_lote: 2 },
        data: { cantidad_actual: 5, updated_at: expect.any(Date) },
      });
      expect(prisma.lotes_ingredientes.update).toHaveBeenNthCalledWith(3, {
        where: { id_lote: 3 },
        data: { cantidad_actual: 3, updated_at: expect.any(Date) },
      });

      expect(prisma.consumos_lote.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({ id_pedido: 1, id_lote: 1, id_ingrediente: 10, cantidad_consumida: 10 }),
          expect.objectContaining({ id_pedido: 1, id_lote: 2, id_ingrediente: 10, cantidad_consumida: 5 }),
          expect.objectContaining({ id_pedido: 1, id_lote: 3, id_ingrediente: 20, cantidad_consumida: 2 }),
        ],
      });
      expect(prisma.pedidos.update).toHaveBeenCalledWith({
        where: { id_pedido: 1 },
        data: { estado_entrega: 'En_Cocina', updated_at: expect.any(Date) },
      });
    });

    it('should NEVER consume expired lots and must fail if only expired stock exists', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 2,
        id_receta: 101,
        estado_entrega: 'Por_Preparar',
      });
      prisma.consumos_lote.count.mockResolvedValue(0);
      prisma.pedido_detalles.findMany.mockResolvedValue([]);
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        {
          id_receta: 101,
          id_ingrediente: 30,
          cantidad_requerida: makeDecimal(5),
          ingredientes: { nombre_ing: 'Leche', unidad_medida: 'L' },
        },
      ]);

      await expect(fifoService.consumirIngredientes(2)).rejects.toThrow(
        'Stock insuficiente para Leche. Requerido: 5, Disponible: 0',
      );

      const lotesQueryArg = prisma.$queryRaw.mock.calls[1][0];
      expect(lotesQueryArg.sql).toContain('"fecha_venc" >=');
      expect(lotesQueryArg.sql).toContain('FOR UPDATE');
      expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
      expect(prisma.consumos_lote.createMany).not.toHaveBeenCalled();
      expect(prisma.pedidos.update).not.toHaveBeenCalled();
    });

    it('should skip expired lots and consume only valid non-expired lots', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { id_lote: 12, id_ingrediente: 40, cantidad_actual: makeDecimal(10) },
        ]);
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 3,
        id_receta: 102,
        estado_entrega: 'Por_Preparar',
      });
      prisma.consumos_lote.count.mockResolvedValue(0);
      prisma.pedido_detalles.findMany.mockResolvedValue([]);
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        {
          id_receta: 102,
          id_ingrediente: 40,
          cantidad_requerida: makeDecimal(4),
          ingredientes: { nombre_ing: 'Mantequilla', unidad_medida: 'Kg' },
        },
      ]);
      prisma.lotes_ingredientes.update.mockResolvedValue({});
      prisma.consumos_lote.createMany.mockResolvedValue({ count: 1 });
      prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 1 });
      prisma.pedidos.update.mockResolvedValue({ id_pedido: 3, estado_entrega: 'En_Cocina' });

      await fifoService.consumirIngredientes(3);

      expect(prisma.lotes_ingredientes.update).toHaveBeenCalledTimes(1);
      expect(prisma.lotes_ingredientes.update).toHaveBeenCalledWith({
        where: { id_lote: 12 },
        data: { cantidad_actual: 6, updated_at: expect.any(Date) },
      });
    });

    it('should prevent double deduction via ConsumoLote even if pedido state was altered', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]);
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 4,
        id_receta: 103,
        estado_entrega: 'Por_Preparar',
      });
      prisma.consumos_lote.count.mockResolvedValue(1);

      await expect(fifoService.consumirIngredientes(4)).rejects.toThrow(
        'El pedido ya fue procesado a "En Cocina"',
      );

      expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
      expect(prisma.consumos_lote.createMany).not.toHaveBeenCalled();
      expect(prisma.pedidos.update).not.toHaveBeenCalled();
    });

    it('should throw error and rollback transaction if stock is insufficient for any ingredient', async () => {
      prisma.$queryRaw
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          { id_lote: 21, id_ingrediente: 50, cantidad_actual: makeDecimal(4) },
        ]);
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 5,
        id_receta: 104,
        estado_entrega: 'Por_Preparar',
      });
      prisma.consumos_lote.count.mockResolvedValue(0);
      prisma.pedido_detalles.findMany.mockResolvedValue([]);
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        {
          id_receta: 104,
          id_ingrediente: 50,
          cantidad_requerida: makeDecimal(10),
          ingredientes: { nombre_ing: 'Azúcar', unidad_medida: 'Kg' },
        },
      ]);

      await expect(fifoService.consumirIngredientes(5)).rejects.toThrow(
        'Stock insuficiente para Azúcar. Requerido: 10, Disponible: 4',
      );

      expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
      expect(prisma.consumos_lote.createMany).not.toHaveBeenCalled();
      expect(prisma.pedidos.update).not.toHaveBeenCalled();
    });
  });

  describe('verificarStockSuficiente', () => {
    it('should correctly verify stock sufficiency across ingredients excluding expired lots', async () => {
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        {
          id_receta: 200,
          id_ingrediente: 1,
          cantidad_requerida: makeDecimal(5),
          ingredientes: { nombre_ing: 'Harina F', unidad_medida: 'Kg' },
        },
        {
          id_receta: 200,
          id_ingrediente: 2,
          cantidad_requerida: makeDecimal(2),
          ingredientes: { nombre_ing: 'Sal', unidad_medida: 'Kg' },
        },
      ]);
      prisma.lotes_ingredientes.groupBy.mockResolvedValue([
        { id_ingrediente: 1, _sum: { cantidad_actual: makeDecimal(10) } },
        { id_ingrediente: 2, _sum: { cantidad_actual: makeDecimal(1) } },
      ]);

      const res = await fifoService.verificarStockSuficiente(200);
      expect(res.suficiente).toBe(false);
      expect(res.detalles).toHaveLength(2);

      expect(prisma.lotes_ingredientes.groupBy).toHaveBeenCalledWith({
        by: ['id_ingrediente'],
        where: {
          id_ingrediente: { in: [1, 2] },
          cantidad_actual: { gt: 0 },
          fecha_venc: { gte: expect.any(Date) },
        },
        _sum: { cantidad_actual: true },
      });

      const harinaDetail = res.detalles.find((d) => d.ingrediente === 'Harina F');
      expect(harinaDetail.requerido).toBe(5);
      expect(harinaDetail.disponible).toBe(10);
      expect(harinaDetail.suficiente).toBe(true);

      const salDetail = res.detalles.find((d) => d.ingrediente === 'Sal');
      expect(salDetail.requerido).toBe(2);
      expect(salDetail.disponible).toBe(1);
      expect(salDetail.suficiente).toBe(false);
    });
  });
});
