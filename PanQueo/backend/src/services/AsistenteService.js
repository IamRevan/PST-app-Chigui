const { Op } = require('sequelize');
const {
  Ingrediente, LoteIngrediente, RecetaIngrediente, ConsumoLote, sequelize,
} = require('../models');
const { obtenerTasaVigente } = require('./TasaCambioService');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const redondear2 = (n) => Math.round(n * 100) / 100;

const convertirAUsd = (monto, moneda, tasaUsd, tasaEur) => {
  if (moneda === 'Bs') {
    return tasaUsd && tasaUsd > 0 ? monto / tasaUsd : 0;
  }
  if (moneda === 'EUR') {
    return tasaUsd && tasaUsd > 0 && tasaEur && tasaEur > 0
      ? monto * (tasaEur / tasaUsd)
      : monto;
  }
  return monto;
};

class AsistenteService {
  async predecirCompra() {
    const ingredientes = await Ingrediente.findAll();
    if (!ingredientes || ingredientes.length === 0) {
      return [];
    }

    const hoy = hoyVET();
    const DIAS_VENTANA = 30;
    const desde = new Date(Date.now() - DIAS_VENTANA * 24 * 60 * 60 * 1000);

    // Stock útil NO vencido por ingrediente
    const stockGrouped = await LoteIngrediente.findAll({
      attributes: [
        'id_ingrediente',
        [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('cantidad_actual')), 0), 'stockActual'],
      ],
      where: {
        cantidad_actual: { [Op.gt]: 0 },
        fecha_venc: { [Op.gte]: hoy },
      },
      group: ['id_ingrediente'],
      raw: true,
    });

    const stockMap = new Map();
    for (const item of stockGrouped) {
      stockMap.set(Number(item.id_ingrediente), Number(item.stockActual || item.get?.('stockActual') || 0));
    }

    // Consumo real de los últimos 30 días desde ConsumoLote (sin joins rotos)
    const consumoGrouped = await ConsumoLote.findAll({
      attributes: [
        'id_ingrediente',
        [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('cantidad_consumida')), 0), 'totalConsumido'],
        [sequelize.fn('MIN', sequelize.col('created_at')), 'primerConsumo'],
      ],
      where: {
        created_at: { [Op.gte]: desde },
      },
      group: ['id_ingrediente'],
      raw: true,
    });

    const ahoraMs = Date.now();
    const consumoMap = new Map();
    for (const item of consumoGrouped) {
      const total = Number(item.totalConsumido || item.get?.('totalConsumido') || 0);
      const primer = item.primerConsumo || item.get?.('primerConsumo');
      const diasReales = primer
        ? Math.min(DIAS_VENTANA, Math.max(1, Math.round((ahoraMs - new Date(primer).getTime()) / (1000 * 60 * 60 * 24))))
        : DIAS_VENTANA;
      consumoMap.set(Number(item.id_ingrediente), redondear2(total / diasReales));
    }

    const predicciones = [];
    for (const ing of ingredientes) {
      const stockActual = redondear2(stockMap.get(Number(ing.id_ingrediente)) || 0);
      const consumoPromedio = consumoMap.get(Number(ing.id_ingrediente)) || 0;
      const stockMinimo = parseFloat(ing.stock_minimo) || 0;
      const sugerido = Math.max(0, (consumoPromedio * 7) - stockActual);

      if (sugerido > 0 || stockActual <= stockMinimo) {
        predicciones.push({
          ingrediente: ing.nombre_ing,
          stockActual,
          stockMinimo,
          consumoPromedioDiario: consumoPromedio,
          sugeridoComprar: redondear2(sugerido),
          critico: stockActual <= stockMinimo,
        });
      }
    }

    return predicciones.sort((a, b) => Number(b.critico) - Number(a.critico));
  }

  async detectarAnomalias(recetaId, cantidadRealUsada, ingredienteId) {
    const cantidadReal = parseFloat(cantidadRealUsada);
    if (!Number.isFinite(cantidadReal) || cantidadReal < 0) return null;

    const recetaIng = await RecetaIngrediente.findOne({
      where: { id_receta: recetaId, id_ingrediente: ingredienteId },
    });
    if (!recetaIng) return null;

    const cantidadTeorica = parseFloat(recetaIng.cantidad_requerida);
    if (!Number.isFinite(cantidadTeorica) || cantidadTeorica <= 0) return null;

    const diferencia = ((cantidadReal - cantidadTeorica) / cantidadTeorica) * 100;

    if (diferencia > 20) {
      return {
        tipo: 'MERMA_EXCESIVA',
        mensaje: `Consumo real excede en ${diferencia.toFixed(1)}% la cantidad teórica`,
        diferencia,
        fecha: new Date().toISOString(),
      };
    }

    return null;
  }

  async sugerirPrecios(idReceta) {
    const recetaIngs = await RecetaIngrediente.findAll({
      where: { id_receta: idReceta },
      include: [{ model: Ingrediente }],
    });

    const tasaReg = await obtenerTasaVigente();
    const tasaUsd = tasaReg && parseFloat(tasaReg.valor_bs_por_usd) > 0
      ? parseFloat(tasaReg.valor_bs_por_usd)
      : null;
    const tasaEur = tasaReg && parseFloat(tasaReg.valor_bs_por_eur) > 0
      ? parseFloat(tasaReg.valor_bs_por_eur)
      : null;

    let costoEnUsd = 0;

    if (recetaIngs.length > 0) {
      const ingredientIds = recetaIngs.map((ri) => ri.id_ingrediente);
      const lotes = await LoteIngrediente.findAll({
        where: {
          id_ingrediente: { [Op.in]: ingredientIds },
        },
        order: [['fecha_ingreso', 'DESC'], ['id_lote', 'DESC']],
      });

      const ultimosLotesMap = new Map();
      for (const lote of lotes) {
        if (!ultimosLotesMap.has(lote.id_ingrediente)) {
          ultimosLotesMap.set(lote.id_ingrediente, lote);
        }
      }

      for (const ri of recetaIngs) {
        const ultimoLote = ultimosLotesMap.get(ri.id_ingrediente);
        if (ultimoLote && ultimoLote.precio_compra_unitario != null) {
          const precioUnitario = parseFloat(ultimoLote.precio_compra_unitario);
          const cantidad = parseFloat(ri.cantidad_requerida);
          if (Number.isFinite(precioUnitario) && Number.isFinite(cantidad)) {
            const precioUsd = convertirAUsd(precioUnitario, ultimoLote.moneda || 'USD', tasaUsd, tasaEur);
            costoEnUsd += cantidad * precioUsd;
          }
        }
      }
    }

    const costoEnBs = tasaUsd ? costoEnUsd * tasaUsd : 0;
    const precioMinimoUsd = costoEnUsd * 1.2;
    const precioSugeridoUsd = costoEnUsd * 1.35;
    const precioMinimoBs = costoEnBs * 1.2;
    const precioSugeridoBs = costoEnBs * 1.35;

    return {
      costoProduccion: {
        USD: redondear2(costoEnUsd),
        Bs: redondear2(costoEnBs),
      },
      precioMinimoRecomendado: {
        USD: redondear2(precioMinimoUsd),
        Bs: redondear2(precioMinimoBs),
      },
      precioSugerido: {
        USD: redondear2(precioSugeridoUsd),
        Bs: redondear2(precioSugeridoBs),
      },
      margenMinimo: '20%',
      tasaCambioUsada: tasaUsd,
    };
  }
}

module.exports = new AsistenteService();
