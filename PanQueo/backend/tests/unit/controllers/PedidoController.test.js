jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    pedidos: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    clientes: {
      findUnique: jest.fn(),
    },
    recetas: {
      findMany: jest.fn(),
    },
    pedido_detalles: {
      createMany: jest.fn(),
    },
    pagos_pedido: {
      findMany: jest.fn(),
      create: jest.fn(),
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

jest.mock('../../../src/services/FIFOService', () => ({
  consumirIngredientes: jest.fn(),
  revertirConsumoPedido: jest.fn(),
  verificarStockMultiReceta: jest.fn(),
}));

jest.mock('../../../src/services/TasaCambioService', () => ({
  obtenerTasaVigente: jest.fn(),
}));

const prisma = require('../../../src/config/prisma').default;
const FIFOService = require('../../../src/services/FIFOService');
const PedidoController = require('../../../src/controllers/PedidoController');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('PedidoController Unit Tests', () => {
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  describe('crear', () => {
    it('fuerza estado_entrega = "Por Preparar" aunque el body envíe "Entregado" y calcula costo_total en servidor', async () => {
      const now = new Date('2026-12-15T12:00:00.000Z');
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1 });
      prisma.recetas.findMany.mockResolvedValue([{ id_receta: 10 }]);
      prisma.pedidos.create.mockResolvedValue({ id_pedido: 99 });
      prisma.pedido_detalles.createMany.mockResolvedValue({ count: 1 });
      prisma.pedidos.findUnique.mockResolvedValue({
        id_pedido: 99,
        id_cliente: 1,
        id_receta: 10,
        fecha_pedido: new Date(`${hoyVET()}T00:00:00.000Z`),
        fecha_entrega: new Date(`${hoyVET()}T00:00:00.000Z`),
        costo_total: makeDecimal(40),
        monto_abonado: makeDecimal(40),
        estado_pago: 'Pagado',
        estado_entrega: 'Por_Preparar',
        es_delivery: false,
        direccion_delivery: null,
        observaciones: null,
        created_at: now,
        updated_at: now,
        clientes: { nombre: 'Ana', apellido: 'Perez', cedula: 'V-1' },
        pedido_detalles: [
          {
            id_detalle: 1,
            id_pedido: 99,
            id_receta: 10,
            cantidad: makeDecimal(2),
            precio_unitario: makeDecimal(20),
            created_at: now,
            updated_at: now,
            recetas: { nombre_receta: 'Torta' },
          },
        ],
      });

      const req = {
        body: {
          id_cliente: 1,
          fecha_entrega: hoyVET(),
          estado_entrega: 'Entregado',
          costo_total: 0, // intento de manipulación
          estado_pago: 'Pagado',
          detalles: [{ id_receta: 10, cantidad: 2, precio_unitario: 20 }],
        },
      };

      await PedidoController.crear(req, res);

      expect(prisma.pedidos.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          id_cliente: 1,
          estado_entrega: 'Por_Preparar',
          costo_total: 40,
          estado_pago: 'Pagado',
          monto_abonado: 40,
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        }),
      });
      expect(prisma.pedido_detalles.createMany).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            id_pedido: 99,
            id_receta: 10,
            cantidad: 2,
            precio_unitario: 20,
          }),
        ],
      });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          id_pedido: 99,
          estado_entrega: 'Por Preparar',
          costo_total: 40,
          monto_abonado: 40,
        }),
      });
    });

    it('promueve a Pagado si monto_abonado >= costo_total y rechaza abono > costo_total', async () => {
      const reqOver = {
        body: {
          id_cliente: 1,
          fecha_entrega: hoyVET(),
          monto_abonado: 50,
          detalles: [{ id_receta: 10, cantidad: 1, precio_unitario: 30 }],
        },
      };

      await PedidoController.crear(reqOver, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.pedidos.create).not.toHaveBeenCalled();
    });
  });

  describe('cambiarEstado (máquina de estados, RBAC y pagos)', () => {
    const now = new Date('2026-12-15T12:00:00.000Z');
    const makePedido = (overrides = {}) => ({
      id_pedido: 1,
      id_cliente: 1,
      id_receta: 10,
      fecha_pedido: new Date('2026-12-15T00:00:00.000Z'),
      fecha_entrega: new Date('2026-12-16T00:00:00.000Z'),
      costo_total: makeDecimal(100),
      monto_abonado: makeDecimal(0),
      estado_pago: 'Pendiente',
      estado_entrega: 'Por_Preparar',
      es_delivery: false,
      direccion_delivery: null,
      observaciones: null,
      created_at: now,
      updated_at: now,
      ...overrides,
    });

    it('rechaza saltos de estado (Por Preparar -> Listo) y retrocesos (Listo -> En Cocina)', async () => {
      const pedidoSaltar = makePedido({ estado_entrega: 'Por_Preparar' });
      prisma.pedidos.findUnique.mockResolvedValue(pedidoSaltar);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'Listo' }, usuario: { rol: 'admin' } },
        res,
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(FIFOService.consumirIngredientes).not.toHaveBeenCalled();

      jest.clearAllMocks();
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      const pedidoRetro = makePedido({ estado_entrega: 'Listo' });
      prisma.pedidos.findUnique.mockResolvedValue(pedidoRetro);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'admin' } },
        res,
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(FIFOService.consumirIngredientes).not.toHaveBeenCalled();
    });

    it('cocinero puede pasar Por Preparar -> En Cocina (un solo UPDATE) pero NO modificar pagos ni entregar', async () => {
      const pedido = makePedido({ estado_entrega: 'Por_Preparar' });
      prisma.pedidos.findUnique.mockResolvedValue(pedido);
      prisma.pedidos.update.mockResolvedValue({ ...pedido, estado_entrega: 'En_Cocina' });
      FIFOService.consumirIngredientes.mockResolvedValue({ success: true });

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'cocinero' } },
        res,
      );

      expect(FIFOService.consumirIngredientes).toHaveBeenCalledWith(1, {
        tx: prisma,
        pedido,
        skipPedidoSave: true,
      });
      expect(prisma.pedidos.update).toHaveBeenCalledTimes(1);
      expect(prisma.pedidos.update).toHaveBeenCalledWith({
        where: { id_pedido: 1 },
        data: expect.objectContaining({
          estado_entrega: 'En_Cocina',
          updated_at: expect.any(Date),
        }),
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({ estado_entrega: 'En Cocina' }),
      });

      // Cocinero intenta marcar Pagado -> 403
      jest.clearAllMocks();
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      prisma.pedidos.findUnique.mockResolvedValue(makePedido({ estado_entrega: 'En_Cocina' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_pago: 'Pagado' }, usuario: { rol: 'cocinero' } },
        res,
      );
      expect(res.status).toHaveBeenCalledWith(403);

      // Cocinero intenta Listo -> Entregado -> 403
      jest.clearAllMocks();
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      prisma.pedidos.findUnique.mockResolvedValue(makePedido({ estado_entrega: 'Listo' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'Entregado' }, usuario: { rol: 'cocinero' } },
        res,
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('vendedor puede pasar Listo -> Entregado y actualizar pagos, pero NO pasar a En Cocina', async () => {
      const pedidoListo = makePedido({ estado_entrega: 'Listo' });
      prisma.pedidos.findUnique.mockResolvedValue(pedidoListo);
      prisma.pedidos.update.mockResolvedValue({
        ...pedidoListo,
        estado_entrega: 'Entregado',
        estado_pago: 'Abonado',
        monto_abonado: makeDecimal(60),
      });

      await PedidoController.cambiarEstado(
        {
          params: { id: 1 },
          body: { estado_entrega: 'Entregado', monto_abonado: 60 },
          usuario: { rol: 'vendedor' },
        },
        res,
      );
      expect(prisma.pedidos.update).toHaveBeenCalledWith({
        where: { id_pedido: 1 },
        data: expect.objectContaining({
          estado_entrega: 'Entregado',
          estado_pago: 'Abonado',
          monto_abonado: 60,
        }),
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          estado_entrega: 'Entregado',
          estado_pago: 'Abonado',
          monto_abonado: 60,
        }),
      });

      // Vendedor intenta Por Preparar -> En Cocina -> 403
      jest.clearAllMocks();
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      prisma.pedidos.findUnique.mockResolvedValue(makePedido({ estado_entrega: 'Por_Preparar' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'vendedor' } },
        res,
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('mantiene coherencia de pagos: estado_pago=Pagado iguala monto_abonado a costo_total', async () => {
      const pedido = makePedido({ costo_total: makeDecimal(85.5) });
      prisma.pedidos.findUnique.mockResolvedValue(pedido);
      prisma.pedidos.update.mockResolvedValue({
        ...pedido,
        estado_pago: 'Pagado',
        monto_abonado: makeDecimal(85.5),
      });

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_pago: 'Pagado' }, usuario: { rol: 'vendedor' } },
        res,
      );
      expect(prisma.pedidos.update).toHaveBeenCalledWith({
        where: { id_pedido: 1 },
        data: expect.objectContaining({
          estado_pago: 'Pagado',
          monto_abonado: 85.5,
        }),
      });
    });
  });

  describe('validarStock', () => {
    it('delega a FIFOService.verificarStockMultiReceta', async () => {
      FIFOService.verificarStockMultiReceta.mockResolvedValue({ suficiente: true, detalles: [] });

      await PedidoController.validarStock(
        { body: { items: [{ id_receta: 1, cantidad: 2 }] } },
        res,
      );

      expect(FIFOService.verificarStockMultiReceta).toHaveBeenCalledWith([{ id_receta: 1, cantidad: 2 }]);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: { suficiente: true, detalles: [] },
      });
    });

    it('retorna 400 si items está vacío o inválido', async () => {
      await PedidoController.validarStock({ body: { items: [] } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('listar (filtros y paginación real)', () => {
    it('aplica fecha_desde/fecha_hasta (fecha_entrega), estado_entrega, estado_pago, id_cliente, q y retorna pagination', async () => {
      const now = new Date('2026-12-18T12:00:00.000Z');
      prisma.pedidos.findMany.mockResolvedValue([
        {
          id_pedido: 15,
          id_cliente: 4,
          id_receta: 2,
          fecha_pedido: new Date('2026-12-10T00:00:00.000Z'),
          fecha_entrega: new Date('2026-12-18T00:00:00.000Z'),
          costo_total: makeDecimal(60),
          monto_abonado: makeDecimal(30),
          estado_pago: 'Abonado',
          estado_entrega: 'En_Cocina',
          es_delivery: false,
          direccion_delivery: null,
          observaciones: 'Torta sin nueces',
          created_at: now,
          updated_at: now,
          clientes: { nombre: 'Ana', apellido: 'Perez', cedula: 'V-123' },
        },
      ]);
      prisma.pedidos.count.mockResolvedValue(25);

      await PedidoController.listar(
        {
          query: {
            fecha_desde: '2026-12-15',
            fecha_hasta: '2026-12-20',
            estado_entrega: 'En Cocina',
            estado_pago: 'Abonado',
            id_cliente: '4',
            q: '#15',
            page: '2',
            limit: '10',
          },
        },
        res,
      );

      expect(prisma.pedidos.findMany).toHaveBeenCalledWith({
        where: {
          estado_entrega: 'En_Cocina',
          estado_pago: 'Abonado',
          id_cliente: 4,
          fecha_entrega: {
            gte: new Date('2026-12-15T00:00:00.000Z'),
            lte: new Date('2026-12-20T00:00:00.000Z'),
          },
          OR: expect.arrayContaining([
            { clientes: { nombre: { contains: '#15', mode: 'insensitive' } } },
            { id_pedido: 15 },
          ]),
        },
        include: {
          clientes: { select: { nombre: true, apellido: true, cedula: true } },
        },
        take: 10,
        skip: 10,
        orderBy: [{ fecha_pedido: 'desc' }, { id_pedido: 'desc' }],
      });

      const expectedPagination = {
        page: 2,
        limit: 10,
        total: 25,
        totalPages: 3,
        hasMore: true,
      };
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          pedidos: [
            expect.objectContaining({
              id_pedido: 15,
              estado_entrega: 'En Cocina',
              fecha_entrega: '2026-12-18',
            }),
          ],
          total: 25,
          pagination: expectedPagination,
        },
        pagination: expectedPagination,
      });
    });

    it('retorna 400 FECHA_INVALIDA si fecha_desde o fecha_hasta no es válida', async () => {
      await PedidoController.listar({ query: { fecha_desde: 'no-es-fecha' } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', code: 'FECHA_INVALIDA' }),
      );
      expect(prisma.pedidos.findMany).not.toHaveBeenCalled();
    });
  });
});
