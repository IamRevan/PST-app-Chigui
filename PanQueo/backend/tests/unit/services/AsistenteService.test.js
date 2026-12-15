jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    historial_tasa_cambio: {
      findFirst: jest.fn(),
    },
    ingredientes: {
      findMany: jest.fn(),
    },
    lotes_ingredientes: {
      groupBy: jest.fn(),
      findMany: jest.fn(),
    },
    consumos_lote: {
      groupBy: jest.fn(),
    },
    receta_ingredientes: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

const prisma = require('../../../src/config/prisma').default;
const AsistenteService = require('../../../src/services/AsistenteService');

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('AsistenteService Unit Tests', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('predecirCompra', () => {
    it('calcula predicciones usando consumos_lote y stock útil no vencido', async () => {
      prisma.ingredientes.findMany.mockResolvedValue([
        { id_ingrediente: 1, nombre_ing: 'Harina', stock_minimo: makeDecimal(10) },
        { id_ingrediente: 2, nombre_ing: 'Azúcar', stock_minimo: makeDecimal(5) },
      ]);

      prisma.lotes_ingredientes.groupBy.mockResolvedValue([
        { id_ingrediente: 1, _sum: { cantidad_actual: makeDecimal(5) } },
        { id_ingrediente: 2, _sum: { cantidad_actual: makeDecimal(20) } },
      ]);

      const hace5Dias = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      prisma.consumos_lote.groupBy.mockResolvedValue([
        {
          id_ingrediente: 1,
          _sum: { cantidad_consumida: makeDecimal(35) },
          _min: { created_at: hace5Dias },
        }, // 35 / 5 = 7/dia -> 7*7 - 5 = 44
        {
          id_ingrediente: 2,
          _sum: { cantidad_consumida: makeDecimal(0) },
          _min: { created_at: null },
        },
      ]);

      const result = await AsistenteService.predecirCompra();

      expect(prisma.ingredientes.findMany).toHaveBeenCalledTimes(1);
      expect(prisma.lotes_ingredientes.groupBy).toHaveBeenCalledWith({
        by: ['id_ingrediente'],
        where: {
          cantidad_actual: { gt: 0 },
          fecha_venc: { gte: expect.any(Date) },
        },
        _sum: { cantidad_actual: true },
      });
      expect(prisma.consumos_lote.groupBy).toHaveBeenCalledWith({
        by: ['id_ingrediente'],
        where: {
          created_at: { gte: expect.any(Date) },
        },
        _sum: { cantidad_consumida: true },
        _min: { created_at: true },
      });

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
      prisma.ingredientes.findMany.mockResolvedValue([]);
      const result = await AsistenteService.predecirCompra();
      expect(result).toEqual([]);
      expect(prisma.consumos_lote.groupBy).not.toHaveBeenCalled();
    });
  });

  describe('detectarAnomalias', () => {
    it('acepta cantidad_real_usada === 0 sin marcar anomalía', async () => {
      prisma.receta_ingredientes.findFirst.mockResolvedValue({
        cantidad_requerida: makeDecimal(10),
      });
      const res = await AsistenteService.detectarAnomalias(1, 0, 2);
      expect(res).toBeNull();
    });

    it('evita división por cero cuando cantidad_requerida === 0', async () => {
      prisma.receta_ingredientes.findFirst.mockResolvedValue({
        cantidad_requerida: makeDecimal(0),
      });
      const res = await AsistenteService.detectarAnomalias(1, 5, 2);
      expect(res).toBeNull();
    });

    it('detecta MERMA_EXCESIVA cuando el consumo excede el 20% teórico', async () => {
      prisma.receta_ingredientes.findFirst.mockResolvedValue({
        cantidad_requerida: makeDecimal(10),
      });
      const res = await AsistenteService.detectarAnomalias(1, 15, 2);
      expect(res).toMatchObject({
        tipo: 'MERMA_EXCESIVA',
        diferencia: 50,
      });
    });
  });

  describe('sugerirPrecios (normalización multimoneda USD / Bs / EUR)', () => {
    test('handles empty recipe ingredients without querying lotes_ingredientes', async () => {
      prisma.receta_ingredientes.findMany.mockResolvedValue([]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(36.5),
      });

      const result = await AsistenteService.sugerirPrecios(1);

      expect(prisma.lotes_ingredientes.findMany).not.toHaveBeenCalled();
      expect(result.costoProduccion).toEqual({ USD: 0, Bs: 0 });
      expect(result.precioMinimoRecomendado).toEqual({ USD: 0, Bs: 0 });
      expect(result.precioSugerido).toEqual({ USD: 0, Bs: 0 });
      expect(result.tasaCambioUsada).toBe(36.5);
    });

    test('normaliza cada lote individualmente a USD sin mezclar USD y Bs en un acumulador', async () => {
      const mockRecetaIngs = [
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: makeDecimal(2) },
        { id_receta: 1, id_ingrediente: 20, cantidad_requerida: makeDecimal(3) },
      ];

      const mockLotes = [
        {
          id_lote: 1,
          id_ingrediente: 10,
          precio_compra_unitario: makeDecimal(5),
          moneda: 'USD',
          fecha_ingreso: new Date('2026-05-01T00:00:00Z'),
        },
        {
          id_lote: 2,
          id_ingrediente: 10,
          precio_compra_unitario: makeDecimal(4),
          moneda: 'USD',
          fecha_ingreso: new Date('2026-01-01T00:00:00Z'),
        },
        {
          id_lote: 3,
          id_ingrediente: 20,
          precio_compra_unitario: makeDecimal(12),
          moneda: 'Bs',
          fecha_ingreso: new Date('2026-06-01T00:00:00Z'),
        },
      ];

      prisma.receta_ingredientes.findMany.mockResolvedValue(mockRecetaIngs);
      prisma.lotes_ingredientes.findMany.mockResolvedValue(mockLotes);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(36.0),
      });

      const result = await AsistenteService.sugerirPrecios(1);

      expect(prisma.lotes_ingredientes.findMany).toHaveBeenCalledWith({
        where: { id_ingrediente: { in: [10, 20] } },
        orderBy: [{ fecha_ingreso: 'desc' }, { id_lote: 'desc' }],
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
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: makeDecimal(2) },
      ]);
      prisma.lotes_ingredientes.findMany.mockResolvedValue([
        {
          id_lote: 1,
          id_ingrediente: 10,
          precio_compra_unitario: makeDecimal(10),
          moneda: 'EUR',
          fecha_ingreso: new Date('2026-05-01T00:00:00Z'),
        },
      ]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(40.0),
        valor_bs_por_eur: makeDecimal(44.0),
      });

      const result = await AsistenteService.sugerirPrecios(1);
      // 2 * 10 EUR * (44/40) = 22 USD -> 880 Bs
      expect(result.costoProduccion.USD).toBe(22);
      expect(result.costoProduccion.Bs).toBe(880);
    });

    test('handles missing lotes for an ingredient gracefully', async () => {
      prisma.receta_ingredientes.findMany.mockResolvedValue([
        { id_receta: 1, id_ingrediente: 10, cantidad_requerida: makeDecimal(2) },
        { id_receta: 1, id_ingrediente: 99, cantidad_requerida: makeDecimal(5) },
      ]);
      prisma.lotes_ingredientes.findMany.mockResolvedValue([
        {
          id_lote: 1,
          id_ingrediente: 10,
          precio_compra_unitario: makeDecimal(5),
          moneda: 'USD',
          fecha_ingreso: new Date('2026-05-01T00:00:00Z'),
        },
      ]);
      prisma.historial_tasa_cambio.findFirst.mockResolvedValue({
        valor_bs_por_usd: makeDecimal(36.0),
      });

      const result = await AsistenteService.sugerirPrecios(1);
      expect(result.costoProduccion.USD).toBe(10);
      expect(result.costoProduccion.Bs).toBe(360);
    });
  });
});
