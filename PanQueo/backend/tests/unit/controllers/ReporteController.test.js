const { Op } = require('sequelize');

jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    historial_tasa_cambio: {
      findFirst: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

jest.mock('../../../src/models', () => ({
  Pedido: {
    findAll: jest.fn(),
  },
  Receta: {},
  DetallePedido: {},
  Ingrediente: {},
  ConsumoLote: {
    findAll: jest.fn(),
  },
  LoteIngrediente: {
    findAll: jest.fn(),
  },
  sequelize: {
    fn: (fnName, col) => `${fnName}(${col})`,
    col: (colName) => colName,
  },
}));

const prisma = require('../../../src/config/prisma').default;
const { Pedido, LoteIngrediente, ConsumoLote } = require('../../../src/models');
const ReporteController = require('../../../src/controllers/ReporteController');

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
      const mockPedidos = [
        { id: 1, estado_entrega: 'Listo', Receta: { nombre_receta: 'Pan Canilla' } },
        { id: 2, estado_entrega: 'En Cocina', Receta: { nombre_receta: 'Pan Canilla' } },
        { id: 3, estado_entrega: 'Entregado', Receta: { nombre_receta: 'Cachito' } },
        { id: 4, estado_entrega: 'Listo', Receta: null },
      ];

      Pedido.findAll.mockResolvedValue(mockPedidos);

      await ReporteController.produccion(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          totalProducido: 4,
          producidosPorReceta: {
            'Pan Canilla': 2,
            Cachito: 1,
            'Sin receta': 1,
          },
          pedidos: mockPedidos,
        },
      });
    });

    test('should apply partial fecha_inicio or fecha_fin filters independently', async () => {
      Pedido.findAll.mockResolvedValue([]);

      req.query = { fecha_inicio: '2026-01-01' };
      await ReporteController.produccion(req, res);
      expect(Pedido.findAll).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          fecha_entrega: { [Op.gte]: '2026-01-01' },
        }),
      }));

      req.query = { fecha_fin: '2026-01-31' };
      await ReporteController.produccion(req, res);
      expect(Pedido.findAll).toHaveBeenLastCalledWith(expect.objectContaining({
        where: expect.objectContaining({
          fecha_entrega: { [Op.lte]: '2026-01-31' },
        }),
      }));
    });

    test('should return status 500 when database throws an error', async () => {
      Pedido.findAll.mockRejectedValue(new Error('Database error'));
      await ReporteController.produccion(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('mermas', () => {
    test('normaliza lotes vencidos en USD y Bs a un único valor estimado en USD', async () => {
      const mockLotesVencidos = [
        {
          id_lote: 1,
          cantidad_actual: '5.5',
          precio_compra_unitario: '2.00',
          moneda: 'USD',
          Ingrediente: { nombre_ing: 'Harina' },
        },
        {
          id_lote: 2,
          cantidad_actual: '2.0',
          precio_compra_unitario: '40.00',
          moneda: 'Bs',
          Ingrediente: { nombre_ing: 'Azúcar' },
        },
        {
          id_lote: 3,
          cantidad_actual: '10.0',
          precio_compra_unitario: null,
          moneda: 'USD',
          Ingrediente: { nombre_ing: 'Levadura' },
        },
      ];

      LoteIngrediente.findAll.mockResolvedValue(mockLotesVencidos);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({ valor_bs_por_usd: '40.00' });

      await ReporteController.mermas(req, res);

      expect(LoteIngrediente.findAll).toHaveBeenCalledWith({
        where: {
          fecha_venc: { [Op.lt]: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/) },
          cantidad_actual: { [Op.gt]: 0 },
        },
        include: expect.any(Array),
        order: [['fecha_venc', 'DESC']],
      });

      // 5.5 * 2 USD = 11 USD + (2 * 40 Bs) / 40 = 2 USD => 13 USD
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          totalLotesVencidos: 3,
          mermaTotal: 17.5,
          mermaValorEstimado: 13,
          lotes: mockLotesVencidos,
        },
      });
    });

    test('should return status 500 when mermas encounters a database error', async () => {
      LoteIngrediente.findAll.mockRejectedValue(new Error('Database error'));
      await ReporteController.mermas(req, res);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('trazabilidad', () => {
    test('no marca falso positivo FEFO cuando el lote más antiguo ya estaba agotado o vencido', async () => {
      const fechaConsumo = '2026-06-10T15:00:00.000Z';
      const consumoAnterior = '2026-06-05T12:00:00.000Z';

      ConsumoLote.findAll
        .mockResolvedValueOnce([
          {
            id_consumo: 2,
            id_pedido: 20,
            id_lote: 3,
            id_ingrediente: 1,
            cantidad_consumida: '5.00',
            createdAt: fechaConsumo,
            Ingrediente: { nombre_ing: 'Harina' },
            LoteIngrediente: { id_lote: 3, fecha_ingreso: '2026-06-01', fecha_venc: '2026-08-01' },
            Pedido: { id_pedido: 20 },
          },
        ])
        .mockResolvedValueOnce([
          // Lote 1 ya fue agotado el 2026-06-05 (ANTES del 2026-06-10)
          { id_lote: 1, ultimo_consumo: consumoAnterior },
        ]);

      LoteIngrediente.findAll.mockResolvedValue([
        // Lote 1: más antiguo pero agotado previamente (cantidad_actual = 0)
        { id_lote: 1, id_ingrediente: 1, cantidad_actual: '0.00', fecha_ingreso: '2026-05-01', fecha_venc: '2026-07-01' },
        // Lote 2: ya estaba vencido al momento del consumo (2026-06-01 < 2026-06-10)
        { id_lote: 2, id_ingrediente: 1, cantidad_actual: '10.00', fecha_ingreso: '2026-04-01', fecha_venc: '2026-06-01' },
        // Lote 3: el consumido
        { id_lote: 3, id_ingrediente: 1, cantidad_actual: '5.00', fecha_ingreso: '2026-06-01', fecha_venc: '2026-08-01' },
      ]);

      await ReporteController.trazabilidad(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          totalRegistros: 1,
          violacionesFEFO: 0,
        }),
      });
    });

    test('sí marca violación FEFO cuando existe un lote vigente con stock disponible más antiguo', async () => {
      const fechaConsumo = '2026-06-10T15:00:00.000Z';

      ConsumoLote.findAll.mockResolvedValueOnce([
        {
          id_consumo: 5,
          id_pedido: 30,
          id_lote: 2,
          id_ingrediente: 1,
          cantidad_consumida: '3.00',
          createdAt: fechaConsumo,
          Ingrediente: { nombre_ing: 'Harina' },
          LoteIngrediente: { id_lote: 2, fecha_ingreso: '2026-06-02', fecha_venc: '2026-09-01' },
          Pedido: { id_pedido: 30 },
        },
      ]);

      LoteIngrediente.findAll.mockResolvedValue([
        // Lote 1: vigente, ingresado antes y aún tiene stock disponible -> violación FEFO real
        { id_lote: 1, id_ingrediente: 1, cantidad_actual: '8.00', fecha_ingreso: '2026-06-01', fecha_venc: '2026-07-15' },
        { id_lote: 2, id_ingrediente: 1, cantidad_actual: '7.00', fecha_ingreso: '2026-06-02', fecha_venc: '2026-09-01' },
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
        { costo_total: '100.00', monto_abonado: '50.00', estado_pago: 'Abonado' },
        { costo_total: '200.00', monto_abonado: '200.00', estado_pago: 'Pagado' },
        { costo_total: '150.00', monto_abonado: '0.00', estado_pago: 'Pendiente' },
      ];

      Pedido.findAll.mockResolvedValue(mockPedidos);

      await ReporteController.balancePedidos(req, res);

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
});
