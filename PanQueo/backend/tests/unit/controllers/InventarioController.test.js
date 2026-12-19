jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    lotes_ingredientes: {
      create: jest.fn(),
      findMany: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
      groupBy: jest.fn(),
    },
    ingredientes: {
      findMany: jest.fn(),
      create: jest.fn(),
      findUnique: jest.fn(),
      update: jest.fn(),
    },
    movimientos_inventario: {
      findMany: jest.fn(),
      count: jest.fn(),
      create: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

const prisma = require('../../../src/config/prisma').default;
const InventarioController = require('../../../src/controllers/InventarioController');

describe('InventarioController - crearLote', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    req = { body: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  test('debe retornar 400 si cantidad_actual <= 0', async () => {
    req.body = {
      id_ingrediente: 1,
      cantidad_actual: 0,
      fecha_ingreso: '2026-05-01',
      fecha_venc: '2026-06-01',
    };

    await InventarioController.crearLote(req, res);
    expect(res.status).toHaveBeenCalledWith(400);
    expect(prisma.lotes_ingredientes.create).not.toHaveBeenCalled();
  });

  test('debe retornar 400 si la fecha de vencimiento es anterior a la fecha de ingreso', async () => {
    req.body = {
      id_ingrediente: 1,
      cantidad_actual: 50,
      fecha_ingreso: '2026-05-10',
      fecha_venc: '2026-05-01',
    };

    await InventarioController.crearLote(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'La fecha de vencimiento debe ser posterior a la fecha de ingreso',
    });
    expect(prisma.lotes_ingredientes.create).not.toHaveBeenCalled();
  });

  test('debe retornar 201 y crear el lote si la fecha de vencimiento es posterior a la fecha de ingreso', async () => {
    const now = new Date('2026-05-01T12:00:00.000Z');
    const mockLote = {
      id_lote: 1,
      id_ingrediente: 1,
      cantidad_actual: 50,
      cantidad_inicial: 50,
      fecha_ingreso: new Date('2026-05-01T00:00:00.000Z'),
      fecha_venc: new Date('2026-05-10T00:00:00.000Z'),
      precio_compra_unitario: null,
      moneda: 'Bs',
      created_at: now,
      updated_at: now,
    };

    req.body = {
      id_ingrediente: 1,
      cantidad_actual: 50,
      fecha_ingreso: '2026-05-01',
      fecha_venc: '2026-05-10',
    };

    prisma.lotes_ingredientes.create.mockResolvedValue(mockLote);

    await InventarioController.crearLote(req, res);

    expect(prisma.lotes_ingredientes.create).toHaveBeenCalledWith({
      data: {
        id_ingrediente: 1,
        cantidad_actual: 50,
        cantidad_inicial: 50,
        fecha_ingreso: new Date('2026-05-01T00:00:00.000Z'),
        fecha_venc: new Date('2026-05-10T00:00:00.000Z'),
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
      },
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: {
        id_lote: 1,
        id_ingrediente: 1,
        cantidad_actual: 50,
        cantidad_inicial: 50,
        fecha_ingreso: '2026-05-01',
        fecha_venc: '2026-05-10',
        precio_compra_unitario: null,
        moneda: 'Bs',
        created_at: now,
        updated_at: now,
      },
    });
  });

  test('debe retornar 201 si la fecha de vencimiento es igual a la fecha de ingreso', async () => {
    const now = new Date('2026-05-10T12:00:00.000Z');
    const mockLote = {
      id_lote: 2,
      id_ingrediente: 1,
      cantidad_actual: 30,
      cantidad_inicial: 30,
      fecha_ingreso: new Date('2026-05-10T00:00:00.000Z'),
      fecha_venc: new Date('2026-05-10T00:00:00.000Z'),
      precio_compra_unitario: null,
      moneda: 'Bs',
      created_at: now,
      updated_at: now,
    };

    req.body = {
      id_ingrediente: 1,
      cantidad_actual: 30,
      fecha_ingreso: '2026-05-10',
      fecha_venc: '2026-05-10',
    };

    prisma.lotes_ingredientes.create.mockResolvedValue(mockLote);

    await InventarioController.crearLote(req, res);

    expect(res.status).toHaveBeenCalledWith(201);
  });

  test('debe retornar 500 si ocurre un error de base de datos al crear el lote', async () => {
    req.body = {
      id_ingrediente: 1,
      cantidad_actual: 50,
      fecha_ingreso: '2026-05-01',
      fecha_venc: '2026-05-10',
    };

    prisma.lotes_ingredientes.create.mockRejectedValue(new Error('Database connection failed'));

    await InventarioController.crearLote(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ status: 'error', message: 'Error al crear lote' });
  });
});

describe('InventarioController - ingredientes, lotes, movimientos y alertas', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    req = { query: {}, params: {}, body: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  test('listarIngredientes calcula stock_actual y stock_vencido excluyendo vencidos del útil', async () => {
    const now = new Date('2026-05-01T00:00:00.000Z');
    prisma.ingredientes.findMany.mockResolvedValue([
      {
        id_ingrediente: 1,
        nombre_ing: 'Harina',
        stock_minimo: 5,
        unidad_medida: 'Kg',
        id_proveedor: null,
        categoria: 'Secos',
        created_at: now,
        updated_at: now,
      },
    ]);
    prisma.lotes_ingredientes.groupBy
      .mockResolvedValueOnce([{ id_ingrediente: 1, _sum: { cantidad_actual: 12.5 } }])
      .mockResolvedValueOnce([{ id_ingrediente: 1, _sum: { cantidad_actual: 3 } }]);

    req.query = { search: 'Har', categoria: 'Secos' };

    await InventarioController.listarIngredientes(req, res);

    expect(prisma.ingredientes.findMany).toHaveBeenCalledWith({
      where: {
        categoria: 'Secos',
        nombre_ing: { contains: 'Har', mode: 'insensitive' },
      },
      orderBy: { nombre_ing: 'asc' },
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: [
        {
          id_ingrediente: 1,
          nombre_ing: 'Harina',
          stock_minimo: 5,
          unidad_medida: 'Kg',
          id_proveedor: null,
          categoria: 'Secos',
          created_at: now,
          updated_at: now,
          stock_actual: 12.5,
          stock_vencido: 3,
        },
      ],
    });
  });

  test('obtenerIngrediente retorna LoteIngredientes serializados y stock calculado', async () => {
    const now = new Date('2026-05-01T00:00:00.000Z');
    const hoy = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
    prisma.ingredientes.findUnique.mockResolvedValue({
      id_ingrediente: 1,
      nombre_ing: 'Harina',
      stock_minimo: 5,
      unidad_medida: 'Kg',
      id_proveedor: null,
      categoria: null,
      created_at: now,
      updated_at: now,
      lotes_ingredientes: [
        {
          id_lote: 10,
          id_ingrediente: 1,
          cantidad_actual: 4,
          cantidad_inicial: 10,
          fecha_ingreso: new Date('2026-01-01T00:00:00.000Z'),
          fecha_venc: new Date('2026-01-10T00:00:00.000Z'),
          precio_compra_unitario: 2.5,
          moneda: 'USD',
          created_at: now,
          updated_at: now,
        },
        {
          id_lote: 11,
          id_ingrediente: 1,
          cantidad_actual: 8,
          cantidad_inicial: 10,
          fecha_ingreso: new Date(`${hoy}T00:00:00.000Z`),
          fecha_venc: new Date(`${hoy}T00:00:00.000Z`),
          precio_compra_unitario: null,
          moneda: 'Bs',
          created_at: now,
          updated_at: now,
        },
      ],
    });
    req.params = { id: '1' };

    await InventarioController.obtenerIngrediente(req, res);

    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({
        id_ingrediente: 1,
        stock_actual: 8,
        stock_vencido: 4,
        LoteIngredientes: [
          expect.objectContaining({
            id_lote: 10,
            fecha_ingreso: '2026-01-01',
            fecha_venc: '2026-01-10',
            precio_compra_unitario: 2.5,
          }),
          expect.objectContaining({
            id_lote: 11,
            fecha_ingreso: hoy,
            fecha_venc: hoy,
            precio_compra_unitario: null,
          }),
        ],
      }),
    });
  });

  test('listarLotes incluye Ingrediente y convierte fechas y decimales', async () => {
    const now = new Date('2026-05-01T00:00:00.000Z');
    prisma.lotes_ingredientes.findMany.mockResolvedValue([
      {
        id_lote: 5,
        id_ingrediente: 2,
        cantidad_actual: 10,
        cantidad_inicial: 10,
        fecha_ingreso: new Date('2026-05-01T00:00:00.000Z'),
        fecha_venc: new Date('2026-06-01T00:00:00.000Z'),
        precio_compra_unitario: 3.25,
        moneda: 'USD',
        created_at: now,
        updated_at: now,
        ingredientes: {
          id_ingrediente: 2,
          nombre_ing: 'Azucar',
          stock_minimo: 2,
          unidad_medida: 'Kg',
          id_proveedor: null,
          categoria: null,
          created_at: now,
          updated_at: now,
        },
      },
    ]);
    req.query = { id_ingrediente: '2' };

    await InventarioController.listarLotes(req, res);

    expect(prisma.lotes_ingredientes.findMany).toHaveBeenCalledWith({
      where: { id_ingrediente: 2 },
      include: { ingredientes: true },
      orderBy: { fecha_venc: 'asc' },
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: [
        expect.objectContaining({
          id_lote: 5,
          cantidad_actual: 10,
          precio_compra_unitario: 3.25,
          fecha_ingreso: '2026-05-01',
          fecha_venc: '2026-06-01',
          Ingrediente: expect.objectContaining({ id_ingrediente: 2, nombre_ing: 'Azucar', stock_minimo: 2 }),
        }),
      ],
    });
  });

  test('listarMovimientos retorna movimientos con Ingrediente, Usuario y pagination', async () => {
    const now = new Date('2026-05-01T12:00:00.000Z');
    prisma.movimientos_inventario.findMany.mockResolvedValue([
      {
        id_movimiento: 7,
        id_ingrediente: 1,
        id_lote: 10,
        id_pedido: null,
        tipo: 'ajuste',
        cantidad_delta: -3,
        stock_resultante: 17,
        motivo: 'Conteo fisico semanal',
        usuario_id: 1,
        created_at: now,
        updated_at: now,
        ingredientes: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
        usuarios: { nombre: 'Ana', apellido: 'Admin' },
      },
    ]);
    prisma.movimientos_inventario.count.mockResolvedValue(1);
    req.query = { id_ingrediente: '1', limit: '10' };

    await InventarioController.listarMovimientos(req, res);

    expect(prisma.movimientos_inventario.findMany).toHaveBeenCalledWith({
      where: { id_ingrediente: 1 },
      include: {
        ingredientes: { select: { nombre_ing: true, unidad_medida: true } },
        usuarios: { select: { nombre: true, apellido: true } },
      },
      orderBy: [{ created_at: 'desc' }, { id_movimiento: 'desc' }],
      take: 10,
      skip: 0,
    });
    expect(prisma.movimientos_inventario.count).toHaveBeenCalledWith({
      where: { id_ingrediente: 1 },
    });
    const expectedPagination = {
      page: 1,
      limit: 10,
      total: 1,
      totalPages: 1,
      hasMore: false,
    };
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: {
        movimientos: [
          expect.objectContaining({
            id_movimiento: 7,
            tipo: 'ajuste',
            cantidad_delta: -3,
            stock_resultante: 17,
            Ingrediente: { nombre_ing: 'Harina', unidad_medida: 'Kg' },
            Usuario: { nombre: 'Ana', apellido: 'Admin' },
          }),
        ],
        pagination: expectedPagination,
      },
      pagination: expectedPagination,
    });
  });

  test('listarMovimientos soporta fecha_desde, fecha_hasta, tipo, page y limit (default 20, max 200)', async () => {
    prisma.movimientos_inventario.findMany.mockResolvedValue([]);
    prisma.movimientos_inventario.count.mockResolvedValue(45);
    req.query = {
      fecha_desde: '2026-05-01',
      fecha_hasta: '2026-05-31',
      tipo: 'consumo',
      page: '2',
    };

    await InventarioController.listarMovimientos(req, res);

    expect(prisma.movimientos_inventario.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          tipo: 'consumo',
          created_at: {
            gte: new Date('2026-05-01T00:00:00.000Z'),
            lte: new Date('2026-05-31T23:59:59.999Z'),
          },
        },
        take: 20,
        skip: 20,
      })
    );
    const expectedPagination = {
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
      hasMore: true,
    };
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { movimientos: [], pagination: expectedPagination },
      pagination: expectedPagination,
    });
  });

  test('listarMovimientos retorna 400 FECHA_INVALIDA ante fecha malformada', async () => {
    req.query = { fecha_hasta: '2026-99-99' };

    await InventarioController.listarMovimientos(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'error', code: 'FECHA_INVALIDA' })
    );
    expect(prisma.movimientos_inventario.findMany).not.toHaveBeenCalled();
  });

  test('crearIngrediente y actualizarIngrediente validan y persisten con timestamps', async () => {
    const now = new Date('2026-05-01T00:00:00.000Z');
    prisma.ingredientes.create.mockResolvedValue({
      id_ingrediente: 9,
      nombre_ing: 'Sal',
      stock_minimo: 1,
      unidad_medida: 'Kg',
      id_proveedor: null,
      categoria: 'Condimentos',
      created_at: now,
      updated_at: now,
    });
    req.body = { nombre_ing: 'Sal', unidad_medida: 'Kg', stock_minimo: '1', categoria: 'Condimentos' };

    await InventarioController.crearIngrediente(req, res);

    expect(prisma.ingredientes.create).toHaveBeenCalledWith({
      data: {
        nombre_ing: 'Sal',
        unidad_medida: 'Kg',
        stock_minimo: 1,
        categoria: 'Condimentos',
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
      },
    });
    expect(res.status).toHaveBeenCalledWith(201);

    jest.clearAllMocks();
    prisma.ingredientes.findUnique.mockResolvedValue({ id_ingrediente: 9 });
    prisma.ingredientes.update.mockResolvedValue({
      id_ingrediente: 9,
      nombre_ing: 'Sal Marina',
      stock_minimo: 2,
      unidad_medida: 'Kg',
      id_proveedor: null,
      categoria: 'Condimentos',
      created_at: now,
      updated_at: now,
    });
    req = { params: { id: '9' }, body: { nombre_ing: 'Sal Marina', stock_minimo: 2 } };

    await InventarioController.actualizarIngrediente(req, res);

    expect(prisma.ingredientes.update).toHaveBeenCalledWith({
      where: { id_ingrediente: 9 },
      data: {
        nombre_ing: 'Sal Marina',
        stock_minimo: 2,
        updated_at: expect.any(Date),
      },
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({ id_ingrediente: 9, nombre_ing: 'Sal Marina', stock_minimo: 2 }),
    });
  });
});
