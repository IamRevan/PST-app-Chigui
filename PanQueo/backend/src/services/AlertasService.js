const { Op } = require('sequelize');
const { sequelize, LoteIngrediente, Ingrediente } = require('../models');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const sumarDiasISO = (fechaISO, dias) => {
  const fecha = new Date(`${fechaISO}T00:00:00Z`);
  fecha.setUTCDate(fecha.getUTCDate() + dias);
  return fecha.toISOString().slice(0, 10);
};

class AlertasService {
  async getAlertasVencimiento() {
    const hoy = hoyVET();
    const dentroDe7Dias = sumarDiasISO(hoy, 7);

    const lotesPorVencer = await LoteIngrediente.findAll({
      where: {
        cantidad_actual: { [Op.gt]: 0 },
        fecha_venc: {
          [Op.between]: [hoy, dentroDe7Dias],
        },
      },
      include: [{ model: Ingrediente }],
      order: [['fecha_venc', 'ASC']],
    });

    const hoyMs = new Date(`${hoy}T00:00:00Z`).getTime();

    return lotesPorVencer.map((lote) => {
      const vencISO = String(lote.fecha_venc).slice(0, 10);
      const diasRestantes = Math.round(
        (new Date(`${vencISO}T00:00:00Z`).getTime() - hoyMs) / (1000 * 60 * 60 * 24)
      );
      return {
        id_lote: lote.id_lote,
        ingrediente: lote.Ingrediente?.nombre_ing || 'Desconocido',
        cantidad: parseFloat(lote.cantidad_actual),
        unidad: lote.Ingrediente?.unidad_medida || '',
        fechaVencimiento: lote.fecha_venc,
        diasRestantes,
        criticidad: diasRestantes <= 3 ? 'ALTA' : 'MEDIA',
      };
    });
  }

  async getStockBajo() {
    const hoy = hoyVET();

    const ingredientes = await Ingrediente.findAll({
      attributes: [
        'id_ingrediente',
        'nombre_ing',
        'stock_minimo',
        'unidad_medida',
        [
          sequelize.fn(
            'COALESCE',
            sequelize.fn('SUM', sequelize.col('LoteIngredientes.cantidad_actual')),
            0
          ),
          'stock_actual',
        ],
      ],
      include: [
        {
          model: LoteIngrediente,
          attributes: [],
          required: false,
          where: {
            cantidad_actual: { [Op.gt]: 0 },
            fecha_venc: { [Op.gte]: hoy },
          },
        },
      ],
      group: [
        'Ingrediente.id_ingrediente',
        'Ingrediente.nombre_ing',
        'Ingrediente.stock_minimo',
        'Ingrediente.unidad_medida',
      ],
      raw: true,
    });

    const stockBajo = [];

    for (const ing of ingredientes) {
      const stockActual = parseFloat(ing.stock_actual) || 0;
      const stockMinimo = parseFloat(ing.stock_minimo) || 0;

      if (stockActual <= stockMinimo) {
        stockBajo.push({
          id_ingrediente: ing.id_ingrediente,
          nombre: ing.nombre_ing,
          stockActual,
          stockMinimo,
          unidad: ing.unidad_medida,
        });
      }
    }

    return stockBajo;
  }
}

module.exports = new AlertasService();
