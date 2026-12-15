import { Request, Response } from 'express';
import prisma from '../config/prisma';
import {
  sincronizarDesdeBCV,
  obtenerTasaVigente,
  hoyVET,
} from '../services/TasaCambioService';

interface TasaSerializable {
  id_tasa: number;
  valor_bs_por_usd: unknown;
  valor_bs_por_eur?: unknown;
  fecha_registro?: Date | string | null;
  fecha_valor?: Date | string | null;
  fuente_referencia?: string | null;
  sincronizado_en?: Date | string | null;
  updated_at?: Date | string | null;
  updatedAt?: Date | string | null;
}

const aDecimalNumero = (valor: unknown): number | null => {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = parseFloat(String(valor));
  return Number.isFinite(numero) ? numero : null;
};

const formatearFechaSolo = (valor: Date | string | null | undefined): string | null => {
  if (valor === null || valor === undefined) return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor.toISOString().slice(0, 10);
  }
  const texto = String(valor).trim();
  if (!texto) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(texto)) return texto.slice(0, 10);
  const parsed = new Date(texto);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString().slice(0, 10);
};

const aFechaDate = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

const esConflictoUnicidad = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === 'P2002');

const serializar = (tasa: TasaSerializable) => ({
  id_tasa: tasa.id_tasa,
  valor_bs_por_usd: aDecimalNumero(tasa.valor_bs_por_usd),
  valor_bs_por_eur: aDecimalNumero(tasa.valor_bs_por_eur),
  fecha_registro: formatearFechaSolo(tasa.fecha_registro),
  fecha_valor: formatearFechaSolo(tasa.fecha_valor),
  fuente_referencia: tasa.fuente_referencia ?? null,
  sincronizado_en: tasa.sincronizado_en ?? null,
  actualizado_en: tasa.updated_at || tasa.updatedAt || null,
  automatico: /bcv/i.test(tasa.fuente_referencia || ''),
});

const construirCambiosActualizacion = (
  usd: number,
  eur: number | null,
  fuente: string,
  hoyDate: Date,
  ahora: Date,
) => ({
  valor_bs_por_usd: usd,
  ...(eur !== null ? { valor_bs_por_eur: eur } : {}),
  fuente_referencia: fuente,
  fecha_registro: hoyDate,
  sincronizado_en: null,
  updated_at: ahora,
});

export const tasaActual = async (_req: Request, res: Response): Promise<void> => {
  try {
    const tasa = await obtenerTasaVigente();
    res.json({
      status: 'success',
      data: tasa
        ? serializar(tasa)
        : { valor_bs_por_usd: null, valor_bs_por_eur: null, mensaje: 'No hay tasa registrada' },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener tasa actual' });
  }
};

/**
 * Sincroniza manualmente contra el BCV (la sincronización automática corre
 * además cada hora en segundo plano).
 */
export const sincronizarTasa = async (req: Request, res: Response): Promise<void> => {
  try {
    const forzar = req.body?.forzar !== false;
    const sobrescribirManual =
      req.body?.sobrescribir_manual === true || req.body?.forzar === true;
    const resultado = await sincronizarDesdeBCV({ forzar, sobrescribirManual });
    res.json({
      status: 'success',
      data: serializar(resultado.tasa),
      meta: {
        actualizada: resultado.actualizada,
        fuente: resultado.fuente,
        fechaValor: resultado.fechaValor,
        respaldo: resultado.respaldo,
      },
    });
  } catch (error: unknown) {
    console.error('[finanzas] sincronizarTasa:', error);
    res.status(502).json({
      status: 'error',
      message: 'No se pudo sincronizar con el BCV. Intenta de nuevo más tarde.',
    });
  }
};

export const registrarTasa = async (req: Request, res: Response): Promise<void> => {
  try {
    const { valor_bs_por_usd, valor_bs_por_eur, fuente_referencia } = req.body || {};
    const usd = parseFloat(valor_bs_por_usd);
    const eur =
      valor_bs_por_eur === undefined || valor_bs_por_eur === null || valor_bs_por_eur === ''
        ? null
        : parseFloat(valor_bs_por_eur);

    if (!Number.isFinite(usd) || usd <= 0) {
      res.status(400).json({ status: 'error', message: 'La tasa USD debe ser un número mayor a 0' });
      return;
    }
    if (eur !== null && (!Number.isFinite(eur) || eur <= 0)) {
      res.status(400).json({ status: 'error', message: 'La tasa EUR debe ser un número mayor a 0' });
      return;
    }

    const hoyDate = aFechaDate(hoyVET());
    const fuente = String(fuente_referencia || 'Manual').trim() || 'Manual';
    const ahora = new Date();

    const existente = await prisma.historial_tasa_cambio.findFirst({
      where: { fecha_valor: hoyDate },
      orderBy: { id_tasa: 'desc' },
    });

    if (existente) {
      const actualizado = await prisma.historial_tasa_cambio.update({
        where: { id_tasa: existente.id_tasa },
        data: construirCambiosActualizacion(usd, eur, fuente, hoyDate, ahora),
      });
      res.status(200).json({ status: 'success', data: serializar(actualizado) });
      return;
    }

    try {
      const tasa = await prisma.historial_tasa_cambio.create({
        data: {
          valor_bs_por_usd: usd,
          valor_bs_por_eur: eur,
          fuente_referencia: fuente,
          fecha_registro: hoyDate,
          fecha_valor: hoyDate,
          sincronizado_en: null,
          created_at: ahora,
          updated_at: ahora,
        },
      });

      res.status(201).json({ status: 'success', data: serializar(tasa) });
      return;
    } catch (error: unknown) {
      if (!esConflictoUnicidad(error)) throw error;
      const concurrente = await prisma.historial_tasa_cambio.findFirst({
        where: { fecha_valor: hoyDate },
        orderBy: { id_tasa: 'desc' },
      });
      if (!concurrente) throw error;
      const actualizado = await prisma.historial_tasa_cambio.update({
        where: { id_tasa: concurrente.id_tasa },
        data: construirCambiosActualizacion(usd, eur, fuente, hoyDate, ahora),
      });
      res.status(200).json({ status: 'success', data: serializar(actualizado) });
      return;
    }
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al registrar tasa' });
  }
};

export const historialTasas = async (_req: Request, res: Response): Promise<void> => {
  try {
    const tasas = await prisma.historial_tasa_cambio.findMany({
      orderBy: [
        { fecha_registro: 'desc' },
        { id_tasa: 'desc' },
      ],
      take: 30,
    });
    res.json({ status: 'success', data: tasas.map(serializar) });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al obtener historial de tasas' });
  }
};
