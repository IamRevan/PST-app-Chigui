jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    ingredientes: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    lotes_ingredientes: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn(),
    },
    movimientos_inventario: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    $transaction: jest.fn(),
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

jest.mock('../../../src/services/AlertasService', () => ({
  getAlertasVencimiento: jest.fn(),
  getStockBajo: jest.fn(),
}));

const prisma = require('../../../src/config/prisma').default;
const InventarioController = require('../../../src/controllers/InventarioController');

describe('InventarioController.ajustarInventario', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));

    req = {
      body: {
        id_lote: 1,
        nueva_cantidad: 50,
        motivo: 'Ajuste por merma',
      },
    };

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  test('debe devolver 400 sin abrir transacción si nueva_cantidad es negativa', async () => {
    req.body.nueva_cantidad = -5;

    await InventarioController.ajustarInventario(req, res);

    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.lotes_ingredientes.findUnique).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test('debe devolver 400 si nueva_cantidad supera cantidad_inicial', async () => {
    const mockLote = {
      id_lote: 1,
      id_ingrediente: 2,
      cantidad_actual: 50,
      cantidad_inicial: 100,
    };
    prisma.lotes_ingredientes.findUnique.mockResolvedValue(mockLote);
    req.body.nueva_cantidad = 150;

    await InventarioController.ajustarInventario(req, res);

    expect(prisma.lotes_ingredientes.findUnique).toHaveBeenCalledWith({
      where: { id_lote: 1 },
    });
    expect(prisma.lotes_ingredientes.update).not.toHaveBeenCalled();
    expect(prisma.movimientos_inventario.create).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test('debe devolver 404 si el lote no existe', async () => {
    prisma.lotes_ingredientes.findUnique.mockResolvedValue(null);

    await InventarioController.ajustarInventario(req, res);

    expect(prisma.lotes_ingredientes.findUnique).toHaveBeenCalledWith({
      where: { id_lote: 1 },
    });
    expect(res.status).toHaveBeenCalledWith(404);
    expect(res.json).toHaveBeenCalledWith({ status: 'error', message: 'Lote no encontrado' });
  });

  test('debe ajustar la cantidad exitosamente sin anomalía cuando la diferencia es <= 20%', async () => {
    const now = new Date('2026-05-01T10:00:00.000Z');
    const mockLote = {
      id_lote: 1,
      id_ingrediente: 3,
      cantidad_actual: 100,
      cantidad_inicial: 100,
      fecha_ingreso: new Date('2026-04-01T00:00:00.000Z'),
      fecha_venc: new Date('2026-06-01T00:00:00.000Z'),
      precio_compra_unitario: null,
      moneda: 'Bs',
      created_at: now,
      updated_at: now,
    };
    const mockLoteActualizado = { ...mockLote, cantidad_actual: 90 };

    prisma.lotes_ingredientes.findUnique.mockResolvedValue(mockLote);
    prisma.lotes_ingredientes.update.mockResolvedValue(mockLoteActualizado);
    prisma.movimientos_inventario.create.mockResolvedValue({ id_movimiento: 1 });
    req.body.nueva_cantidad = 90;

    await InventarioController.ajustarInventario(req, res);

    expect(prisma.lotes_ingredientes.update).toHaveBeenCalledWith({
      where: { id_lote: 1 },
      data: {
        cantidad_actual: 90,
        updated_at: expect.any(Date),
      },
    });
    expect(prisma.movimientos_inventario.create).toHaveBeenCalledWith({
      data: {
        id_ingrediente: 3,
        id_lote: 1,
        id_pedido: null,
        tipo: 'ajuste',
        cantidad_delta: -10,
        stock_resultante: 90,
        motivo: 'Ajuste por merma',
        usuario_id: null,
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
      },
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: {
        lote: {
          ...mockLoteActualizado,
          fecha_ingreso: '2026-04-01',
          fecha_venc: '2026-06-01',
        },
        anomalia: null,
      },
    });
  });

  test('debe ajustar la cantidad exitosamente con anomalía cuando la diferencia es > 20%', async () => {
    const now = new Date('2026-05-01T10:00:00.000Z');
    const mockLote = {
      id_lote: 1,
      id_ingrediente: 3,
      cantidad_actual: 100,
      cantidad_inicial: 100,
      fecha_ingreso: new Date('2026-04-01T00:00:00.000Z'),
      fecha_venc: new Date('2026-06-01T00:00:00.000Z'),
      precio_compra_unitario: null,
      moneda: 'Bs',
      created_at: now,
      updated_at: now,
    };
    const mockLoteActualizado = { ...mockLote, cantidad_actual: 50 };

    prisma.lotes_ingredientes.findUnique.mockResolvedValue(mockLote);
    prisma.lotes_ingredientes.update.mockResolvedValue(mockLoteActualizado);
    prisma.movimientos_inventario.create.mockResolvedValue({ id_movimiento: 2 });
    req.body.nueva_cantidad = 50;

    await InventarioController.ajustarInventario(req, res);

    expect(prisma.movimientos_inventario.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        tipo: 'ajuste',
        cantidad_delta: -50,
        stock_resultante: 50,
      }),
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: {
        lote: {
          ...mockLoteActualizado,
          fecha_ingreso: '2026-04-01',
          fecha_venc: '2026-06-01',
        },
        anomalia: {
          tipo: 'AJUSTE_SIGNIFICATIVO',
          mensaje: 'Ajuste de 50.00 unidades (50.0% del total)',
        },
      },
    });
  });

  test('debe devolver 500 si ocurre una excepción inesperada', async () => {
    prisma.lotes_ingredientes.findUnique.mockRejectedValue(new Error('Database error'));

    await InventarioController.ajustarInventario(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'Error al ajustar inventario',
    });
  });
});
