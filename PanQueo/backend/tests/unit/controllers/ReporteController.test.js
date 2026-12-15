jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    historial_tasa_cambio: {
      findFirst: jest.fn(),
    },
    pedidos: {
      findMany: jest.fn(),
    },
    lotes_ingredientes: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
    consumos_lote: {
      findMany: jest.fn(),
      groupBy: jest.fn(),
    },
    pagos_pedido: {
      findMany: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

jest.mock('../../../src/services/FIFOService', () => ({
  agregarRequerimientosDeLineas: jest.fn(),
}));

const prisma = require('../../../src/config/prisma').default;
const FIFOService = require('../../../src/services/FIFOService');
const ReporteController = require('../../../src/controllers/ReporteController');

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('ReporteController', () => {
  let req;
  let res;

  beforeEach(() => {
    req = { query: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
  });

  describe('produccion', () => {
    test('should return production report without date filter', async () => {
      const mockPedidosRaw = [
        {
          id_pedido: 1,
          fecha_pedido: new Date('2026-01-01T00:00:00Z'),
          fecha_entrega: new Date('2026-01-02T00:00:00Z'),
          costo_total: makeDecimal(20),
          monto_abonado: makeDecimal(10),
          estado_entrega: 'Listo',
          recetas: { id_receta: 1, nombre_receta: 'Pan Canilla', precio_sugerido: makeDecimal(5) },
          pedido_detalles: [],
        },
        {
          id_pedido: 2,
          fecha_pedido: new Date('2026-01-01T00:00:00Z'),
          fecha_entrega: new Date('2026-01-02T00:00:00Z'),
          costo_total: makeDecimal(15),
          monto_abonado: makeDecimal(15),
          estado_entrega: 'En_Cocina',
          recetas: { id_receta: 1, nombre_receta: 'Pan Canilla', precio_sugerido: null },
          pedido_detalles: [],
        },
        {
          id_pedido: 3,
          fecha_pedido: new Date('2026-01-01T00:00:00Z'),
          fecha_entrega: new Date('2026-01-03T00:00:00Z'),
          costo_total: makeDecimal(10),
          monto_abonado: makeDecimal(10),
          estado_entrega: 'Entregado',
          recetas: { id_receta: 2, nombre_receta: 'Cachito', precio_sugerido: makeDecimal(3.5) },
          pedido_detalles: [],
        },
        {
          id_pedido: 4,
          fecha_pedido: new Date('2026-01-01T00:00:00Z'),
          fecha_entrega: new Date('2026-01-04T00:00:00Z'),
          costo_total: makeDecimal(12),
          monto_abonado: makeDecimal(0),
          estado_entrega: 'Listo',
          recetas: null,
          pedido_detalles: [],
        },
      ];

      prisma.pedidos.findMany.mockResolvedValue(mockPedidosRaw);

      await ReporteController.produccion(req, res);

      expect(prisma.pedidos.findMany).toHaveBeenCalledWith({
        where: {
          estado_entrega: { in: ['Entregado', 'Listo', 'En_Cocina'] },
        },
        include: {
          recetas: true,
          pedido_detalles: {
            include: { recetas: true },
          },
        },
        orderBy: { fecha_entrega: 'asc' },
      });

      const payload = res.json.mock.calls[0][0];
      expect(payload.status).toBe('success');
      expect(payload.data.totalProducido).toBe(4);
      expect(payload.data.producidosPorReceta).toEqual({
        'Pan Canilla': 2,
        Cachito: 1,
        'Sin receta': 1,
      });
      expect(payload.data.pedidos[1].estado_entrega).toBe('En Cocina');
      expect(payload.data.pedidos[0].fecha_entrega).toBe('2026-01-02');
      expect(payload.data.pedidos[0].Receta.precio_sugerido).toBe(5);
    });

    test('should apply partial fecha_inicio or fecha_fin filters independently', async () => {
      prisma.pedidos.findMany.mockResolvedValue([]);

      req.query = { fecha_inicio: '2026-01-01' };
      await ReporteController.produccion(req, res);
      expect(prisma.pedidos.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            fecha_entrega: { gte: new Date('2026-01-01T00:00:00.000Z') },
          }),
        }),
      );

      req.query = { fecha_fin: '2026-01-31' };
      await ReporteController.produccion(req, res);
      expect(prisma.pedidos.findMany).toHaveBeenLastCalledWith(
        expect.objectContaining({
          where: expect.objectContaining({
            fecha_entrega: { lte: new Date('2026-01-31T00:00:00.000Z') },
          }),
        }),
      );
    });

    test('should return status 500 when database throws an error', async () => {
      prisma.pedidos.findMany.mockRejectedValue(new Error('Database error'));
      await ReporteController.produccion(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('mermas', () => {
    test('normaliza lotes vencidos en USD y Bs a un único valor estimado en USD', async () => {
      const mockLotesVencidosRaw = [
        {
          id_lote: 1,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(5.5),
          cantidad_inicial: makeDecimal(10),
          fecha_ingreso: new Date('2026-01-01T00:00:00Z'),
          fecha_venc: new Date('2026-02-01T00:00:00Z'),
          precio_compra_unitario: makeDecimal(2.0),
          moneda: 'USD',
          ingredientes: {
            id_ingrediente: 1,
            nombre_ing: 'Harina',
            stock_minimo: makeDecimal(5),
            unidad_medida: 'Kg',
          },
        },
        {
          id_lote: 2,
          id_ingrediente: 2,
          cantidad_actual: makeDecimal(2.0),
          cantidad_inicial: makeDecimal(5),
          fecha_ingreso: new Date('2026-01-01T00:00:00Z'),
          fecha_venc: new Date('2026-02-01T00:00:00Z'),
          precio_compra_unitario: makeDecimal(40.0),
          moneda: 'Bs',
          ingredientes: {
            id_ingrediente: 2,
            nombre_ing: 'Azúcar',
            stock_minimo: makeDecimal(3),
            unidad_medida: 'Kg',
          },
        },
        {
          id_lote: 3,
          id_ingrediente: 3,
          cantidad_actual: makeDecimal(10.0),
          cantidad_inicial: makeDecimal(10),
          fecha_ingreso: new Date('2026-01-01T00:00:00Z'),
          fecha_venc: new Date('2026-02-01T00:00:00Z'),
          precio_compra_unitario: null,
          moneda: 'USD',
          ingredientes: {
            id_ingrediente: 3,
            nombre_ing: 'Levadura',
            stock_minimo: makeDecimal(1),
            unidad_medida: 'g',
          },
        },
      ];

      prisma.lotes_ingredientes.findMany.mockResolvedValue(mockLotesVencidosRaw);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(40.0),
      });

      await ReporteController.mermas(req, res);

      expect(prisma.lotes_ingredientes.findMany).toHaveBeenCalledWith({
        where: {
          fecha_venc: { lt: expect.any(Date) },
          cantidad_actual: { gt: 0 },
        },
        include: { ingredientes: true },
        orderBy: { fecha_venc: 'desc' },
      });

      // 5.5 * 2 USD = 11 USD + (2 * 40 Bs) / 40 = 2 USD => 13 USD
      const payload = res.json.mock.calls[0][0];
      expect(payload.status).toBe('success');
      expect(payload.data.totalLotesVencidos).toBe(3);
      expect(payload.data.mermaTotal).toBe(17.5);
      expect(payload.data.mermaValorEstimado).toBe(13);
      expect(payload.data.lotes[0]).toMatchObject({
        id_lote: 1,
        cantidad_actual: 5.5,
        fecha_venc: '2026-02-01',
        Ingrediente: expect.objectContaining({ nombre_ing: 'Harina', stock_minimo: 5 }),
      });
    });

    test('should return status 500 when mermas encounters a database error', async () => {
      prisma.lotes_ingredientes.findMany.mockRejectedValue(new Error('Database error'));
      await ReporteController.mermas(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('trazabilidad', () => {
    test('no marca falso positivo FEFO cuando el lote más antiguo ya estaba agotado o vencido', async () => {
      const fechaConsumo = new Date('2026-06-10T15:00:00.000Z');
      const consumoAnterior = new Date('2026-06-05T12:00:00.000Z');

      prisma.consumos_lote.findMany.mockResolvedValueOnce([
        {
          id_consumo: 2,
          id_pedido: 20,
          id_lote: 3,
          id_ingrediente: 1,
          cantidad_consumida: makeDecimal(5.0),
          created_at: fechaConsumo,
          ingredientes: { nombre_ing: 'Harina' },
          lotes_ingredientes: {
            id_lote: 3,
            fecha_ingreso: new Date('2026-06-01T00:00:00Z'),
            fecha_venc: new Date('2026-08-01T00:00:00Z'),
          },
          pedidos: { id_pedido: 20, id_cliente: 1, fecha_entrega: new Date('2026-06-11T00:00:00Z') },
        },
      ]);

      prisma.consumos_lote.groupBy.mockResolvedValueOnce([
        // Lote 1 ya fue agotado el 2026-06-05 (ANTES del 2026-06-10)
        { id_lote: 1, _max: { created_at: consumoAnterior } },
      ]);

      prisma.lotes_ingredientes.findMany.mockResolvedValue([
        // Lote 1: más antiguo pero agotado previamente (cantidad_actual = 0)
        {
          id_lote: 1,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(0),
          fecha_ingreso: new Date('2026-05-01T00:00:00Z'),
          fecha_venc: new Date('2026-07-01T00:00:00Z'),
        },
        // Lote 2: ya estaba vencido al momento del consumo (2026-06-01 < 2026-06-10)
        {
          id_lote: 2,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(10),
          fecha_ingreso: new Date('2026-04-01T00:00:00Z'),
          fecha_venc: new Date('2026-06-01T00:00:00Z'),
        },
        // Lote 3: el consumido
        {
          id_lote: 3,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(5),
          fecha_ingreso: new Date('2026-06-01T00:00:00Z'),
          fecha_venc: new Date('2026-08-01T00:00:00Z'),
        },
      ]);

      await ReporteController.trazabilidad(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          totalRegistros: 1,
          violacionesFEFO: 0,
          registros: [
            expect.objectContaining({
              lote: {
                id_lote: 3,
                fecha_ingreso: '2026-06-01',
                fecha_venc: '2026-08-01',
              },
            }),
          ],
        }),
      });
    });

    test('sí marca violación FEFO cuando existe un lote vigente con stock disponible más antiguo', async () => {
      const fechaConsumo = new Date('2026-06-10T15:00:00.000Z');

      prisma.consumos_lote.findMany.mockResolvedValueOnce([
        {
          id_consumo: 5,
          id_pedido: 30,
          id_lote: 2,
          id_ingrediente: 1,
          cantidad_consumida: makeDecimal(3.0),
          created_at: fechaConsumo,
          ingredientes: { nombre_ing: 'Harina' },
          lotes_ingredientes: {
            id_lote: 2,
            fecha_ingreso: new Date('2026-06-02T00:00:00Z'),
            fecha_venc: new Date('2026-09-01T00:00:00Z'),
          },
          pedidos: { id_pedido: 30, id_cliente: 1, fecha_entrega: new Date('2026-06-11T00:00:00Z') },
        },
      ]);

      prisma.lotes_ingredientes.findMany.mockResolvedValue([
        // Lote 1: vigente, ingresado antes y aún tiene stock disponible -> violación FEFO real
        {
          id_lote: 1,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(8),
          fecha_ingreso: new Date('2026-06-01T00:00:00Z'),
          fecha_venc: new Date('2026-07-15T00:00:00Z'),
        },
        {
          id_lote: 2,
          id_ingrediente: 1,
          cantidad_actual: makeDecimal(7),
          fecha_ingreso: new Date('2026-06-02T00:00:00Z'),
          fecha_venc: new Date('2026-09-01T00:00:00Z'),
        },
      ]);

      await ReporteController.trazabilidad(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          violacionesFEFO: 1,
          registros: [expect.objectContaining({ fefo: false, lotes_mas_antiguos_omitidos: [1] })],
        }),
      });
    });
  });

  describe('balancePedidos', () => {
    test('should generate balance report correctly', async () => {
      const mockPedidos = [
        { costo_total: makeDecimal(100), monto_abonado: makeDecimal(50), estado_pago: 'Abonado' },
        { costo_total: makeDecimal(200), monto_abonado: makeDecimal(200), estado_pago: 'Pagado' },
        { costo_total: makeDecimal(150), monto_abonado: makeDecimal(0), estado_pago: 'Pendiente' },
      ];

      prisma.pedidos.findMany.mockResolvedValue(mockPedidos);

      await ReporteController.balancePedidos(req, res);

      expect(prisma.pedidos.findMany).toHaveBeenCalledWith({
        where: { estado_entrega: { not: 'Cancelado' } },
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          totalVentas: 450,
          totalAbonado: 250,
          balancePendiente: 200,
          totalPedidos: 3,
          pendientes: 1,
          abonados: 1,
          pagados: 1,
        },
      });
    });
  });

  describe('cierreCaja', () => {
    test('retorna 400 si la fecha tiene formato inválido', async () => {
      req.query = { fecha: '2026-02-31' };
      await ReporteController.cierreCaja(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.pagos_pedido.findMany).not.toHaveBeenCalled();
    });

    test('agrupa pagos por método y moneda y calcula estimado en Bs', async () => {
      req.query = { fecha: '2026-06-10' };
      prisma.pagos_pedido.findMany.mockResolvedValue([
        {
          id_pago: 1,
          id_pedido: 10,
          monto_usd: makeDecimal(25),
          monto_original: makeDecimal(25),
          moneda: 'USD',
          tasa_bcv_usada: null,
          metodo_pago: 'Zelle',
          fecha_pago: new Date('2026-06-10T14:00:00Z'),
          pedidos: {
            id_pedido: 10,
            costo_total: makeDecimal(50),
            estado_pago: 'Abonado',
            clientes: { nombre: 'Carlos', apellido: 'Perez' },
          },
          usuarios: { nombre: 'Ana', apellido: 'Admin' },
        },
        {
          id_pago: 2,
          id_pedido: 10,
          monto_usd: makeDecimal(15),
          monto_original: makeDecimal(600),
          moneda: 'Bs',
          tasa_bcv_usada: makeDecimal(40),
          metodo_pago: 'Pago Movil',
          fecha_pago: new Date('2026-06-10T18:30:00Z'),
          pedidos: {
            id_pedido: 10,
            costo_total: makeDecimal(50),
            estado_pago: 'Abonado',
            clientes: { nombre: 'Carlos', apellido: 'Perez' },
          },
          usuarios: { nombre: 'Ana', apellido: 'Admin' },
        },
      ]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(40),
      });

      await ReporteController.cierreCaja(req, res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.status).toBe('success');
      expect(payload.data.fecha).toBe('2026-06-10');
      expect(payload.data.cantidad_pagos).toBe(2);
      expect(payload.data.total_usd).toBe(40);
      expect(payload.data.total_bs_estimado).toBe(1600);
      expect(payload.data.por_metodo).toHaveLength(2);
      expect(payload.data.pagos[0].Usuario).toEqual({ nombre: 'Ana', apellido: 'Admin' });
      expect(payload.data.pagos[0].Pedido.Cliente).toEqual({ nombre: 'Carlos', apellido: 'Perez' });
    });
  });

  describe('agendaProduccion', () => {
    test('mapea estado_entrega a formato UI y consolida insumos contra stock útil', async () => {
      req.query = { fecha_inicio: '2026-06-10', fecha_fin: '2026-06-17' };

      prisma.pedidos.findMany.mockResolvedValue([
        {
          id_pedido: 1,
          id_receta: 5,
          fecha_entrega: new Date('2026-06-11T00:00:00Z'),
          estado_entrega: 'En_Cocina',
          costo_total: makeDecimal(50),
          clientes: { nombre: 'Carlos', apellido: 'Perez' },
          recetas: { id_receta: 5, nombre_receta: 'Torta' },
          pedido_detalles: [
            {
              id_receta: 5,
              cantidad: makeDecimal(2),
              recetas: { id_receta: 5, nombre_receta: 'Torta' },
            },
          ],
        },
      ]);

      FIFOService.agregarRequerimientosDeLineas.mockResolvedValue(
        new Map([[1, { cantidad: 4, nombre: 'Harina', unidad: 'Kg' }]]),
      );
      prisma.lotes_ingredientes.groupBy.mockResolvedValue([
        { id_ingrediente: 1, _sum: { cantidad_actual: makeDecimal(3) } },
      ]);

      await ReporteController.agendaProduccion(req, res);

      const payload = res.json.mock.calls[0][0];
      expect(payload.status).toBe('success');
      expect(payload.data.total_pedidos).toBe(1);
      expect(payload.data.dias[0].fecha).toBe('2026-06-11');
      expect(payload.data.dias[0].pedidos[0].estado_entrega).toBe('En Cocina');
      expect(payload.data.insumos_consolidados).toEqual([
        {
          id_ingrediente: 1,
          nombre_ing: 'Harina',
          unidad_medida: 'Kg',
          requerido: 4,
          disponible: 3,
          faltante: 1,
          suficiente: false,
        },
      ]);
    });
  });
});
