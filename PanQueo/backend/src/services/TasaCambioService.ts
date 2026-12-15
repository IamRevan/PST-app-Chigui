/**
 * TasaCambioService
 * Persiste las tasas oficiales (USD y EUR) del BCV en `historial_tasa_cambio`.
 * Una fila por "fecha valor": si el BCV publica la tasa del día siguiente,
 * se actualiza esa fila en lugar de duplicarla.
 */

import type { historial_tasa_cambio } from '@prisma/client';
import prisma from '../config/prisma';
import { obtenerTasasBCV } from './BCVService';

export const FUENTE_AUTO = 'BCV (auto)';

export interface SincronizarOpciones {
  forzar?: boolean;
  sobrescribirManual?: boolean;
}

export interface SincronizarResultado {
  tasa: historial_tasa_cambio;
  actualizada: boolean;
  fuente: string;
  fechaValor: string;
  respaldo: boolean;
  omitidaPorManual?: boolean;
}

interface TasasBCVResponse {
  usd: number | null;
  eur: number | null;
  fechaValor: string | null;
  fuente: string;
  respaldo?: boolean;
}

/** Fecha local en Venezuela (America/Caracas, UTC-4) en formato YYYY-MM-DD. */
export const hoyVET = (fecha: Date = new Date()): string => {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const mapa = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return `${mapa.year}-${mapa.month}-${mapa.day}`;
};

const esFuenteManual = (fuente?: string | null): boolean =>
  Boolean(fuente) && !/bcv/i.test(String(fuente));

const aNumero = (valor: unknown): number | null => {
  if (valor === null || valor === undefined || valor === '') return null;
  const numero = parseFloat(String(valor));
  return Number.isFinite(numero) ? numero : null;
};

/** El BCV entrega 8 decimales; la tabla guarda 4. Se normaliza para comparar sin ruido. */
const aCuatroDecimales = (valor: unknown): number | null => {
  const numero = aNumero(valor);
  return numero === null ? null : Math.round(numero * 10000) / 10000;
};

const aFechaDate = (valor: Date | string | null | undefined): Date | null => {
  if (!valor) return null;
  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : valor;
  }
  const texto = String(valor).trim();
  if (!texto) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(texto)) {
    const d = new Date(`${texto}T00:00:00.000Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
};

const esConflictoUnicidad = (error: unknown): boolean =>
  Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === 'P2002');

/** Tasa vigente: la de fecha de registro más reciente. */
export const obtenerTasaVigente = (): Promise<historial_tasa_cambio | null> =>
  prisma.historial_tasa_cambio.findFirst({
    orderBy: [
      { fecha_registro: 'desc' },
      { id_tasa: 'desc' },
    ],
  });

const actualizarFilaBCV = async (
  existente: historial_tasa_cambio,
  {
    usd,
    eur,
    fechaValor,
    fechaValorDate,
    ahora,
    tasas,
    sobrescribirManual,
  }: {
    usd: number;
    eur: number | null;
    fechaValor: string;
    fechaValorDate: Date;
    ahora: Date;
    tasas: TasasBCVResponse;
    sobrescribirManual: boolean;
  },
): Promise<SincronizarResultado> => {
  if (esFuenteManual(existente.fuente_referencia) && !sobrescribirManual) {
    return {
      tasa: existente,
      actualizada: false,
      fuente: existente.fuente_referencia || FUENTE_AUTO,
      fechaValor,
      respaldo: !!tasas.respaldo,
      omitidaPorManual: true,
    };
  }

  const usdPrevio = aNumero(existente.valor_bs_por_usd);
  const eurPrevio = aNumero(existente.valor_bs_por_eur);
  const cambia = usdPrevio !== usd || (eur !== null && eurPrevio !== eur);

  // Se actualiza siempre `sincronizado_en` para que la UI muestre la última
  // verificación real, aunque la tasa no haya cambiado.
  const tasaActualizada = await prisma.historial_tasa_cambio.update({
    where: { id_tasa: existente.id_tasa },
    data: {
      valor_bs_por_usd: usd,
      ...(eur !== null ? { valor_bs_por_eur: eur } : {}),
      fecha_registro: aFechaDate(existente.fecha_registro) ?? fechaValorDate,
      fuente_referencia: FUENTE_AUTO,
      sincronizado_en: ahora,
      updated_at: ahora,
    },
  });

  return {
    tasa: tasaActualizada,
    actualizada: cambia,
    fuente: tasas.fuente,
    fechaValor,
    respaldo: !!tasas.respaldo,
  };
};

/**
 * Sincroniza las tasas con el BCV.
 */
export const sincronizarDesdeBCV = async ({
  forzar = false,
  sobrescribirManual = false,
}: SincronizarOpciones = {}): Promise<SincronizarResultado> => {
  const tasas = (await obtenerTasasBCV({ forzar })) as TasasBCVResponse;
  const fechaValorDate = aFechaDate(tasas.fechaValor) ?? aFechaDate(hoyVET())!;
  const fechaValor = fechaValorDate.toISOString().slice(0, 10);

  const usd = aCuatroDecimales(tasas.usd);
  if (usd === null || usd <= 0) {
    throw new Error('El BCV no devolvió una tasa USD válida');
  }
  const eurCrudo = aCuatroDecimales(tasas.eur);
  const eur = eurCrudo !== null && eurCrudo > 0 ? eurCrudo : null;
  const ahora = new Date();

  const existente = await prisma.historial_tasa_cambio.findFirst({
    where: { fecha_valor: fechaValorDate },
    orderBy: { id_tasa: 'desc' },
  });

  if (!existente) {
    try {
      const tasa = await prisma.historial_tasa_cambio.create({
        data: {
          fecha_registro: fechaValorDate,
          fecha_valor: fechaValorDate,
          valor_bs_por_usd: usd,
          valor_bs_por_eur: eur,
          fuente_referencia: FUENTE_AUTO,
          sincronizado_en: ahora,
          created_at: ahora,
          updated_at: ahora,
        },
      });
      return {
        tasa,
        actualizada: true,
        fuente: tasas.fuente,
        fechaValor,
        respaldo: !!tasas.respaldo,
      };
    } catch (error: unknown) {
      if (!esConflictoUnicidad(error)) throw error;
      const concurrente = await prisma.historial_tasa_cambio.findFirst({
        where: { fecha_valor: fechaValorDate },
        orderBy: { id_tasa: 'desc' },
      });
      if (!concurrente) throw error;
      return actualizarFilaBCV(concurrente, {
        usd,
        eur,
        fechaValor,
        fechaValorDate,
        ahora,
        tasas,
        sobrescribirManual,
      });
    }
  }

  return actualizarFilaBCV(existente, {
    usd,
    eur,
    fechaValor,
    fechaValorDate,
    ahora,
    tasas,
    sobrescribirManual,
  });
};
