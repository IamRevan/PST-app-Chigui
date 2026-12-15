jest.mock('../../../src/config/prisma', () => {
  const prismaMock = {
    historial_tasa_cambio: {
      findFirst: jest.fn(),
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

jest.mock('../../../src/services/BCVService', () => ({
  obtenerTasasBCV: jest.fn(),
}));

const prisma = require('../../../src/config/prisma').default;
const { obtenerTasasBCV } = require('../../../src/services/BCVService');
const {
  sincronizarDesdeBCV,
  obtenerTasaVigente,
  hoyVET,
} = require('../../../src/services/TasaCambioService');

describe('TasaCambioService.hoyVET', () => {
  test('calcula la fecha local en America/Caracas (UTC-4)', () => {
    // 2026-10-29 01:30 UTC son las 21:30 del 2026-10-28 en Caracas
    expect(hoyVET(new Date('2026-10-29T01:30:00Z'))).toBe('2026-10-28');
    expect(hoyVET(new Date('2026-10-29T05:00:00Z'))).toBe('2026-10-29');
  });
});

describe('TasaCambioService.obtenerTasaVigente', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('consulta la tasa más reciente ordenada por fecha_registro e id_tasa descendentes', async () => {
    const fila = { id_tasa: 12, valor_bs_por_usd: '890.0000' };
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(fila);

    const resultado = await obtenerTasaVigente();

    expect(prisma.historial_tasa_cambio.findFirst).toHaveBeenCalledWith({
      orderBy: [{ fecha_registro: 'desc' }, { id_tasa: 'desc' }],
    });
    expect(resultado).toBe(fila);
  });
});

describe('TasaCambioService.sincronizarDesdeBCV', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('crea una fila nueva con USD y EUR cuando no existe la fecha valor', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 888.1183,
      eur: 989.71903352,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(null);
    prisma.historial_tasa_cambio.create.mockImplementation(async ({ data }) => ({
      id_tasa: 10,
      ...data,
    }));

    const resultado = await sincronizarDesdeBCV({ forzar: true });

    expect(prisma.historial_tasa_cambio.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
        fecha_valor: new Date('2026-10-28T00:00:00.000Z'),
        valor_bs_por_usd: 888.1183,
        valor_bs_por_eur: 989.719,
        fuente_referencia: 'BCV (auto)',
        sincronizado_en: expect.any(Date),
        created_at: expect.any(Date),
        updated_at: expect.any(Date),
      }),
    });
    expect(resultado.actualizada).toBe(true);
    expect(resultado.fechaValor).toBe('2026-10-28');
  });

  test('actualiza la fila existente de la misma fecha valor', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 890,
      eur: 990,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });

    const fila = {
      id_tasa: 5,
      valor_bs_por_usd: '888.1183',
      valor_bs_por_eur: '989.7190',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
    };
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(fila);
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ where, data }) => ({
      ...fila,
      ...where,
      ...data,
    }));

    const resultado = await sincronizarDesdeBCV();

    expect(prisma.historial_tasa_cambio.create).not.toHaveBeenCalled();
    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalledWith({
      where: { id_tasa: 5 },
      data: expect.objectContaining({
        valor_bs_por_usd: 890,
        valor_bs_por_eur: 990,
        fuente_referencia: 'BCV (auto)',
        sincronizado_en: expect.any(Date),
        updated_at: expect.any(Date),
      }),
    });
    expect(resultado.tasa.valor_bs_por_usd).toBe(890);
    expect(resultado.tasa.valor_bs_por_eur).toBe(990);
    expect(resultado.actualizada).toBe(true);
  });

  test('no marca cambio si las tasas son idénticas pero registra la sincronización', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 888.1183,
      eur: 989.719,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });

    const fila = {
      id_tasa: 6,
      valor_bs_por_usd: '888.1183',
      valor_bs_por_eur: '989.7190',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
    };
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(fila);
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ data }) => ({
      ...fila,
      ...data,
    }));

    const resultado = await sincronizarDesdeBCV();

    expect(resultado.actualizada).toBe(false);
    expect(resultado.tasa.sincronizado_en).toBeInstanceOf(Date);
    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalled();
  });

  test('propaga el error si el BCV no entrega tasa USD válida (> 0)', async () => {
    obtenerTasasBCV.mockResolvedValue({ usd: null, eur: 990, fechaValor: null, fuente: 'BCV' });
    await expect(sincronizarDesdeBCV()).rejects.toThrow(/USD/);

    obtenerTasasBCV.mockResolvedValue({ usd: 0, eur: 990, fechaValor: '2026-10-28', fuente: 'BCV' });
    await expect(sincronizarDesdeBCV()).rejects.toThrow(/USD/);
  });

  test('no sobrescribe una tasa manual del mismo día salvo que sobrescribirManual sea true', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 890,
      eur: 990,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });

    const filaManual = {
      id_tasa: 7,
      valor_bs_por_usd: '900.0000',
      valor_bs_por_eur: '1000.0000',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'Manual',
    };
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(filaManual);
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ data }) => ({
      ...filaManual,
      ...data,
    }));

    const sinForzar = await sincronizarDesdeBCV({ forzar: true });
    expect(sinForzar.actualizada).toBe(false);
    expect(sinForzar.omitidaPorManual).toBe(true);
    expect(prisma.historial_tasa_cambio.update).not.toHaveBeenCalled();

    const forzado = await sincronizarDesdeBCV({ forzar: true, sobrescribirManual: true });
    expect(forzado.actualizada).toBe(true);
    expect(forzado.tasa.valor_bs_por_usd).toBe(890);
    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalled();
  });

  test('resuelve conflicto de unicidad P2002 actualizando la fila concurrente', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 891.5,
      eur: 995.25,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });

    const filaConcurrente = {
      id_tasa: 15,
      valor_bs_por_usd: '890.0000',
      valor_bs_por_eur: '990.0000',
      fecha_registro: new Date('2026-10-28T00:00:00.000Z'),
      fuente_referencia: 'BCV (auto)',
    };
    prisma.historial_tasa_cambio.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(filaConcurrente);
    prisma.historial_tasa_cambio.create.mockRejectedValue({ code: 'P2002' });
    prisma.historial_tasa_cambio.update.mockImplementation(async ({ data }) => ({
      ...filaConcurrente,
      ...data,
    }));

    const resultado = await sincronizarDesdeBCV({ forzar: true });

    expect(prisma.historial_tasa_cambio.update).toHaveBeenCalledWith({
      where: { id_tasa: 15 },
      data: expect.objectContaining({
        valor_bs_por_usd: 891.5,
        valor_bs_por_eur: 995.25,
      }),
    });
    expect(resultado.actualizada).toBe(true);
    expect(resultado.tasa.id_tasa).toBe(15);
  });

  test('propaga errores distintos de P2002 al crear', async () => {
    obtenerTasasBCV.mockResolvedValue({
      usd: 891.5,
      eur: 995.25,
      fechaValor: '2026-10-28',
      fuente: 'BCV',
      respaldo: false,
    });
    prisma.historial_tasa_cambio.findFirst.mockResolvedValue(null);
    prisma.historial_tasa_cambio.create.mockRejectedValue(new Error('DB connection lost'));

    await expect(sincronizarDesdeBCV()).rejects.toThrow('DB connection lost');
  });
});
