jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    historial_tasa_cambio: {
      findFirst: jest.fn(),
      findMany: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
  };
  return {
    __esModule: true,
    default: prismaMock,
    prisma: prismaMock,
  };
});

jest.mock('../../../src/services/TasaCambioService', () => ({
  sincronizarDesdeBCV: jest.fn(),
  obtenerTasaVigente: jest.fn(),
  hoyVET: jest.fn(() => '2026-10-28'),
}));

const { Prisma } = require('@prisma/client');
const prisma = require('../../../src/config/prisma').default;
const FinanzasController = require('../../../src/controllers/FinanzasController');
const {
  sincronizarDesdeBCV,
  obtenerTasaVigente,
  hoyVET,
} = require('../../../src/services/TasaCambioService');

const ORDEN_VIGENTE = [
  { fecha_registro: 'desc' },
  { id_tasa: 'desc' },
];

describe('FinanzasController - tasaActual', () => {
  let req;
  let res;

  beforeEach(() => {
    req = {};
    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
  });

  test('devuelve USD y EUR serializados de la tasa vigente delegando a TasaCambioService.obtenerTasaVigente', async () => {
    obtenerTasaVigente.mockResolvedValue({
      id_tasa: 7,
      valor_bs_por_usd: new Prisma.Decimal('888.1183'),
      valor_bs_por_eur: new Prisma.Decimal('989.7190'),
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
      sincronizado_en: new Date('2026-10-28T12:00:00Z'),
      updated_at: new Date('2026-10-28T12:00:00Z'),
    });

    await FinanzasController.tasaActual(req, res);

    expect(obtenerTasaVigente).toHaveBeenCalled();
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({
        id_tasa: 7,
        valor_bs_por_usd: 888.1183,
        valor_bs_por_eur: 989.719,
        fecha_registro: '2026-10-28',
        fecha_valor: '2026-10-28',
        automatico: true,
      }),
    });
  });

  test('devuelve objeto por defecto cuando no hay ninguna tasa registrada', async () => {
    obtenerTasaVigente.mockResolvedValue(null);

    await FinanzasController.tasaActual(req, res);

    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: { valor_bs_por_usd: null, valor_bs_por_eur: null, mensaje: 'No hay tasa registrada' },
    });
  });

  test('devuelve 500 cuando falla la consulta', async () => {
    obtenerTasaVigente.mockRejectedValue(new Error('Database error'));

    await FinanzasController.tasaActual(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'Error al obtener tasa actual',
    });
  });
});

describe('FinanzasController - registrarTasa (manual / upsert)', () => {
  let req;
  let res;

  beforeEach(() => {
    req = { body: {} };
    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
    hoyVET.mockReturnValue('2026-10-28');
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(null);
  });

  test('registra USD y EUR manualmente cuando no existe tasa para hoy VET', async () => {
    req.body = { valor_bs_por_usd: 888.5, valor_bs_por_eur: 990.25, fuente_referencia: 'Manual' };
    prisma.historial_tasa_cambio.create.mockImplementation(async ({ data }) => ({
      id_tasa: 2,
      ...data,
    }));

    await FinanzasController.registrarTasa(req, res);

    expect(prisma.historial_tasa_cambio.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        valor_bs_por_usd: 888.5,
        valor_bs_por_eur: 990.25,
        fuente_referencia: 'Manual',
        fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
        fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
        sincronizado_en: null,
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
      }),
    });
    expect(res.status).toHaveBeenCalledWith(201);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({
        valor_bs_por_usd: 888.5,
        valor_bs_por_eur: 990.25,
        fecha_registro: '2026-10-28',
        fecha_valor: '2026-10-28',
        automatico: false,
      }),
    });
  });

  test('actualiza (upsert) la fila existente del día VET en lugar de duplicarla', async () => {
    const existente = {
      id_tasa: 5,
      valor_bs_por_usd: '880.0000',
      valor_bs_por_eur: '980.0000',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
      sincronizado_en: new Date(),
    };
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(existente);
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ data }) => ({
      ...existente,
      ...data,
    }));
    req.body = { valor_bs_por_usd: 895.5, valor_bs_por_eur: 1005.25 };

    await FinanzasController.registrarTasa(req, res);

    expect(prisma.historial_tasa_cambio.create).not.toHaveBeenCalled();
    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalledWith({
      where: { id_tasa: 5 },
      data: expect.objectContaining({
        valor_bs_por_usd: 895.5,
        valor_bs_por_eur: 1005.25,
        fuente_referencia: 'Manual',
        sincronizado_en: null,
        updated_at: expect.any(Date),
      }),
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({ valor_bs_por_usd: 895.5, valor_bs_por_eur: 1005.25, automatico: false }),
    });
  });

  test('resuelve conflicto P2002 actualizando el registro concurrente del día', async () => {
    const concurrente = {
      id_tasa: 8,
      valor_bs_por_usd: '880.0000',
      valor_bs_por_eur: '980.0000',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
      sincronizado_en: new Date(),
    };
    prisma.historial_tasa_cambio.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(concurrente);
    prisma.historial_tasa_cambio.create.mockRejectedValue({ code: 'P2002' });
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ data }) => ({
      ...concurrente,
      ...data,
    }));
    req.body = { valor_bs_por_usd: 892.0 };

    await FinanzasController.registrarTasa(req, res);

    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalledWith({
      where: { id_tasa: 8 },
      data: expect.objectContaining({
        valor_bs_por_usd: 892.0,
        fuente_referencia: 'Manual',
        sincronizado_en: null,
      }),
    });
    expect(res.status).toHaveBeenCalledWith(200);
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({ id_tasa: 8, valor_bs_por_usd: 892, automatico: false }),
    });
  });

  test('usa "Manual" por defecto si no se envía fuente', async () => {
    req.body = { valor_bs_por_usd: 890 };
    prisma.historial_tasa_cambio.create.mockImplementation(async ({ data }) => ({
      id_tasa: 3,
      ...data,
    }));

    await FinanzasController.registrarTasa(req, res);

    expect(prisma.historial_tasa_cambio.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ fuente_referencia: 'Manual' }),
    });
  });

  test('rechaza una tasa USD inválida', async () => {
    req.body = { valor_bs_por_usd: 0 };

    await FinanzasController.registrarTasa(req, res);

    expect(prisma.historial_tasa_cambio.create).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
  });

  test('rechaza una tasa EUR inválida', async () => {
    req.body = { valor_bs_por_usd: 890, valor_bs_por_eur: -5 };

    await FinanzasController.registrarTasa(req, res);

    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'La tasa EUR debe ser un número mayor a 0',
    });
  });

  test('devuelve 500 cuando falla el registro', async () => {
    req.body = { valor_bs_por_usd: 890 };
    prisma.historial_tasa_cambio.create.mockRejectedValue(new Error('Insert error'));

    await FinanzasController.registrarTasa(req, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'Error al registrar tasa',
    });
  });
});

describe('FinanzasController - sincronizarTasa (automático BCV)', () => {
  let res;

  beforeEach(() => {
    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
  });

  test('sincroniza contra el BCV y devuelve las tasas guardadas', async () => {
    sincronizarDesdeBCV.mockResolvedValue({
      tasa: {
        id_tasa: 9,
        valor_bs_por_usd: new Prisma.Decimal('888.1183'),
        valor_bs_por_eur: new Prisma.Decimal('989.7190'),
        fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
        fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
        fuente_referencia: 'BCV (auto)',
        sincronizado_en: new Date(),
        updated_at: new Date(),
      },
      actualizada: true,
      fuente: 'BCV',
      fechaValor: '2026-10-28',
      respaldo: false,
    });

    await FinanzasController.sincronizarTasa({ body: {} }, res);

    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: expect.objectContaining({
        valor_bs_por_usd: 888.1183,
        valor_bs_por_eur: 989.719,
        fecha_registro: '2026-10-28',
        fecha_valor: '2026-10-28',
      }),
      meta: expect.objectContaining({ actualizada: true, fuente: 'BCV', fechaValor: '2026-10-28' }),
    });
  });

  test('devuelve 502 sanitizado sin filtrar error interno crudo si el BCV falla', async () => {
    sincronizarDesdeBCV.mockRejectedValue(new Error('ECONNRESET internal socket details'));

    await FinanzasController.sincronizarTasa({ body: {} }, res);

    expect(res.status).toHaveBeenCalledWith(502);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'No se pudo sincronizar con el BCV. Intenta de nuevo más tarde.',
    });
  });
});

describe('FinanzasController - historialTasas', () => {
  let res;

  beforeEach(() => {
    res = {
      json: jest.fn().mockReturnThis(),
      status: jest.fn().mockReturnThis(),
    };
    jest.clearAllMocks();
  });

  test('devuelve el historial ordenado con límite de 30 y con la tasa EUR', async () => {
    prisma.historial_tasa_cambio.findMany.mockResolvedValue([
      {
        id_tasa: 2,
        valor_bs_por_usd: new Prisma.Decimal('890.0000'),
        valor_bs_por_eur: new Prisma.Decimal('995.0000'),
        fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
        fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
        fuente_referencia: 'BCV (auto)',
      },
      {
        id_tasa: 1,
        valor_bs_por_usd: new Prisma.Decimal('888.1183'),
        valor_bs_por_eur: null,
        fecha_registro: new Date('2026-10-27T00:00:00.000Z'),
        fecha_valor: null,
        fuente_referencia: 'BCV',
      },
    ]);

    await FinanzasController.historialTasas({}, res);

    expect(prisma.historial_tasa_cambio.findMany).toHaveBeenCalledWith({
      orderBy: ORDEN_VIGENTE,
      take: 30,
    });
    expect(res.json).toHaveBeenCalledWith({
      status: 'success',
      data: [
        expect.objectContaining({
          valor_bs_por_usd: 890,
          valor_bs_por_eur: 995,
          fecha_registro: '2026-10-28',
          fecha_valor: '2026-10-28',
        }),
        expect.objectContaining({
          valor_bs_por_usd: 888.1183,
          valor_bs_por_eur: null,
          fecha_registro: '2026-10-27',
          fecha_valor: null,
        }),
      ],
    });
  });

  test('devuelve 500 cuando falla la consulta del historial', async () => {
    prisma.historial_tasa_cambio.findMany.mockRejectedValue(new Error('Query error'));

    await FinanzasController.historialTasas({}, res);

    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({
      status: 'error',
      message: 'Error al obtener historial de tasas',
    });
  });
});
