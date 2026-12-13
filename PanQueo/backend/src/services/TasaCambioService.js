/**
 * TasaCambioService
 * Persiste las tasas oficiales (USD y EUR) del BCV en `historial_tasa_cambio`.
 * Una fila por "fecha valor": si el BCV publica la tasa del día siguiente,
 * se actualiza esa fila en lugar de duplicarla.
 */

const { HistorialTasaCambio } = require('../models');
const { obtenerTasasBCV } = require('./BCVService');

const FUENTE_AUTO = 'BCV (auto)';

/** Fecha local en Venezuela (America/Caracas, UTC-4) en formato YYYY-MM-DD. */
const hoyVET = (fecha = new Date()) => {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Caracas',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(fecha);
  const mapa = Object.fromEntries(partes.map((p) => [p.type, p.value]));
  return `${mapa.year}-${mapa.month}-${mapa.day}`;
};

const esFuenteManual = (fuente) => Boolean(fuente) && !/bcv/i.test(String(fuente));

const aNumero = (valor) => {
  const numero = parseFloat(valor);
  return Number.isFinite(numero) ? numero : null;
};

/** El BCV entrega 8 decimales; la tabla guarda 4. Se normaliza para comparar sin ruido. */
const aCuatroDecimales = (valor) => {
  const numero = aNumero(valor);
  return numero === null ? null : Math.round(numero * 10000) / 10000;
};

/** Tasa vigente: la de fecha de registro más reciente. */
const obtenerTasaVigente = () =>
  HistorialTasaCambio.findOne({
    order: [
      ['fecha_registro', 'DESC'],
      ['id_tasa', 'DESC'],
    ],
  });

const actualizarFilaBCV = async (existente, { usd, eur, fechaValor, ahora, tasas, sobrescribirManual }) => {
  if (esFuenteManual(existente.fuente_referencia) && !sobrescribirManual) {
    return {
      tasa: existente,
      actualizada: false,
      fuente: existente.fuente_referencia,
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
  existente.valor_bs_por_usd = usd;
  if (eur !== null) existente.valor_bs_por_eur = eur;
  existente.fecha_registro = existente.fecha_registro || fechaValor;
  existente.fuente_referencia = FUENTE_AUTO;
  existente.sincronizado_en = ahora;
  await existente.save();

  return { tasa: existente, actualizada: cambia, fuente: tasas.fuente, fechaValor, respaldo: !!tasas.respaldo };
};

/**
 * Sincroniza las tasas con el BCV.
 * @param {{ forzar?: boolean, sobrescribirManual?: boolean }} opciones
 * @returns {Promise<{ tasa: object, actualizada: boolean, fuente: string, fechaValor: string, respaldo: boolean }>}
 */
const sincronizarDesdeBCV = async ({ forzar = false, sobrescribirManual = false } = {}) => {
  const tasas = await obtenerTasasBCV({ forzar });
  const fechaValor = tasas.fechaValor || hoyVET();

  const usd = aCuatroDecimales(tasas.usd);
  if (usd === null || usd <= 0) {
    throw new Error('El BCV no devolvió una tasa USD válida');
  }
  const eurCrudo = aCuatroDecimales(tasas.eur);
  const eur = eurCrudo !== null && eurCrudo > 0 ? eurCrudo : null;
  const ahora = new Date();

  const existente = await HistorialTasaCambio.findOne({
    where: { fecha_valor: fechaValor },
    order: [['id_tasa', 'DESC']],
  });

  if (!existente) {
    try {
      const tasa = await HistorialTasaCambio.create({
        fecha_registro: fechaValor,
        fecha_valor: fechaValor,
        valor_bs_por_usd: usd,
        valor_bs_por_eur: eur,
        fuente_referencia: FUENTE_AUTO,
        sincronizado_en: ahora,
      });
      return { tasa, actualizada: true, fuente: tasas.fuente, fechaValor, respaldo: !!tasas.respaldo };
    } catch (error) {
      if (error?.name !== 'SequelizeUniqueConstraintError') throw error;
      const concurrente = await HistorialTasaCambio.findOne({
        where: { fecha_valor: fechaValor },
        order: [['id_tasa', 'DESC']],
      });
      if (!concurrente) throw error;
      return actualizarFilaBCV(concurrente, { usd, eur, fechaValor, ahora, tasas, sobrescribirManual });
    }
  }

  return actualizarFilaBCV(existente, { usd, eur, fechaValor, ahora, tasas, sobrescribirManual });
};

module.exports = {
  sincronizarDesdeBCV,
  obtenerTasaVigente,
  hoyVET,
  FUENTE_AUTO,
};
