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
  Ingrediente: {
    findAll: jest.fn(),
  },
  LoteIngrediente: {
    findAll: jest.fn(),
  },
  RecetaIngrediente: {
    findOne: jest.fn(),
    findAll: jest.fn(),
  },
  ConsumoLote: {
    findAll: jest.fn(),
  },
  sequelize: {
    fn: (fnName, col) => `${fnName}(${col})`,
    col: (colName) => colName,
  },
}));

const prisma = require('../../../src/config/prisma').default;
const models = require('../../../src/models');
const AsistenteService = require('../../../src/services/AsistenteService');

describe('AsistenteService Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('predecirCompra', () => {
    it('calcula predicciones usando ConsumoLote y stock útil no vencido', async () => {
      models.Ingrediente.findAll.mockResolvedValue([
        { id_ingrediente: 1, nombre_ing: 'Harina', stock_minimo: '10.00' },
        { id_ingrediente: 2, nombre_ing: 'Azúcar', stock_minimo: '5.00' },
      ]);

      models.LoteIngrediente.findAll.mockResolvedValue([
        { id_ingrediente: 1, stockActual: '5.00' },
        { id_ingrediente: 2, stockActual: '20.00' },
      ]);

      const hace5Dias = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000).toISOString();
      models.ConsumoLote.findAll.mockResolvedValue([
        { id_ingrediente: 1, totalConsumido: '35.00', primerConsumo: hace5Dias }, // 35 / 5 = 7/dia -> 7*7 - 5 = 44
        { id_ingrediente: 2, totalConsumido: '0.00', primerConsumo: null },
      ]);

      const result = await AsistenteService.predecirCompra();

      expect(models.Ingrediente.findAll).toHaveBeenCalledTimes(1);
      expect(models.LoteIngrediente.findAll).toHaveBeenCalledTimes(1);
      expect(models.ConsumoLote.findAll).toHaveBeenCalledTimes(1);

      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        ingrediente: 'Harina',
        stockActual: 5,
        stockMinimo: 10,
        consumoPromedioDiario: 7,
        sugeridoComprar: 44,
        critico: true,
      });
    });

    it('retorna arreglo vacío si no existen ingredientes', async () => {
      models.Ingrediente.findAll.mockResolvedValue([]);
      const result = await AsistenteService.predecirCompra();
      expect(result).toEqual([]);
      expect(models.ConsumoLote.findAll).not.toHaveBeenCalled();
    });
  });

  describe('detectarAnomalias', () => {
    it('acepta cantidad_real_usada === 0 sin marcar anomalía', async () => {
      models.RecetaIngrediente.findOne.mockResolvedValue({ cantidad_requerida: '10' });
      const res = await AsistenteService.detectarAnomalias(1, 0, 2);
      expect(res).toBeNull();
    });

    it('evita división por cero cuando cantidad_requerida === 0', async () => {
      models.RecetaIngrediente.findOne.mockResolvedValue({ cantidad_requerida: '0' });
      const res = await AsistenteService.detectarAnomalias(1, 5, 2);
      expect(res).toBeNull();
    });

    it('detecta MERMA_EXCESIVA cuando el consumo excede el 20% teórico', async () => {
      models.RecetaIngrediente.findOne.mockResolvedValue({ cantidad_requerida: '10' });
      const res = await AsistenteService.detectarAnomalias(1, 15, 2);
      expect(res).toMatchObject({
        tipo: 'MERMA_EXCESIVA',
        diferencia: 50,
      });
    });
  });

  describe('sugerirPrecios (normalización multimoneda USD / Bs / EUR)', () => {
    test('handles empty recipe ingredients without querying LoteIngrediente', async () => {
      models.RecetaIngrediente.findAll.mockResolvedValue([]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({ valor_bs_por_usd: '36.5' });

      const result = await AsistenteService.sugerirPrecios(1);

      expect(models.LoteIngrediente.findAll).not.toHaveBeenCalled();
      expect(result.costoProduccion).toEqual({ USD: 0, Bs: 0 });
      expect(result.precioMinimoRecomendado).toEqual({ USD: 0, Bs: 0 });
      expect(result.precioSugerido).toEqual({ USD: 0, Bs: 0 });
      expect(result.tasaCambioUsada).toBe(36.5);
    });

    test('normaliza cada lote individualmente a USD sin mezclar USD y Bs en un acumulador', async () => {
      const mockRecetaIngs = [
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: '2' },
        { id_receta: 1, id_ingrediente: 20, cantidad_requerida: '3' },
      ];

      const mockLotes = [
        { id_lote: 1, id_ingrediente: 10, precio_compra_unitario: '5.00', moneda: 'USD', fecha_ingreso: '2026-05-01' },
        { id_lote: 2, id_ingrediente: 10, precio_compra_unitario: '4.00', moneda: 'USD', fecha_ingreso: '2026-01-01' },
        { id_lote: 3, id_ingrediente: 20, precio_compra_unitario: '12.00', moneda: 'Bs', fecha_ingreso: '2026-06-01' },
      ];

      models.RecetaIngrediente.findAll.mockResolvedValue(mockRecetaIngs);
      models.LoteIngrediente.findAll.mockResolvedValue(mockLotes);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({ valor_bs_por_usd: '36.0' });

      const result = await AsistenteService.sugerirPrecios(1);

      expect(models.LoteIngrediente.findAll).toHaveBeenCalledWith({
        where: { id_ingrediente: { [Op.in]: [10, 20] } },
        order: [['fecha_ingreso', 'DESC'], ['id_lote', 'DESC']],
      });

      // Ing 10: 2 * 5.00 USD = 10.00 USD
      // Ing 20: 3 * (12.00 Bs / 36.0) = 1.00 USD
      // Total = 11.00 USD / 396.00 Bs
      expect(result.costoProduccion.USD).toBe(11);
      expect(result.costoProduccion.Bs).toBe(396);
      expect(result.precioMinimoRecomendado.USD).toBe(13.2);
      expect(result.precioSugerido.USD).toBe(14.85);
    });

    test('convierte correctamente lotes en EUR usando valor_bs_por_eur / valor_bs_por_usd', async () => {
      models.RecetaIngrediente.findAll.mockResolvedValue([
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: '2' },
      ]);
      models.LoteIngrediente.findAll.mockResolvedValue([
        { id_lote: 1, id_ingrediente: 10, precio_compra_unitario: '10.00', moneda: 'EUR', fecha_ingreso: '2026-05-01' },
      ]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: '40.0',
        valor_bs_por_eur: '44.0',
      });

      const result = await AsistenteService.sugerirPrecios(1);
      // 2 * 10 EUR * (44/40) = 22 USD -> 880 Bs
      expect(result.costoProduccion.USD).toBe(22);
      expect(result.costoProduccion.Bs).toBe(880);
    });

    test('handles missing lotes for an ingredient gracefully', async () => {
      models.RecetaIngrediente.findAll.mockResolvedValue([
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: '2' },
        { id_receta: 1, id_ingrediente: 99, cantidad_requerida: '5' },
      ]);
      models.LoteIngrediente.findAll.mockResolvedValue([
        { id_lote: 1, id_ingrediente: 10, precio_compra_unitario: '5.00', moneda: 'USD', fecha_ingreso: '2026-05-01' },
      ]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({ valor_bs_por_usd: '36.0' });

      const result = await AsistenteService.sugerirPrecios(1);
      expect(result.costoProduccion.USD).toBe(10);
      expect(result.costoProduccion.Bs).toBe(360);
    });
  });
});
