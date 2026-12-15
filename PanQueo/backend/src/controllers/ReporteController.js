const { Op } = require('sequelize');
const {
  Pedido, Cliente, Receta, Ingrediente, ConsumoLote, LoteIngrediente, DetallePedido, PagoPedido, Usuario, sequelize,
} = require('../models');
const { obtenerTasaVigente } = require('../services/TasaCambioService');
const FIFOService = require('../services/FIFOService');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const fechaVETDe = (fecha) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date(fecha));
const redondear2 = (n) => Math.round(n * 100) / 100;
const sumarDiasISO = (fechaISO, dias) => {
  const d = new Date(`${fechaISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
};
const FECHA_ISO_RE = /^\d{4}-\d{2}-\d{2}$/;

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

exports.produccion = async (req, res) => {
  try {
    const { fecha_inicio, fecha_fin } = req.query;
    const where = {};
    if (fecha_inicio && fecha_fin) {
      where.fecha_entrega = { [Op.between]: [fecha_inicio, fecha_fin] };
    } else if (fecha_inicio) {
      where.fecha_entrega = { [Op.gte]: fecha_inicio };
    } else if (fecha_fin) {
      where.fecha_entrega = { [Op.lte]: fecha_fin };
    }

    const pedidos = await Pedido.findAll({
      where: { ...where, estado_entrega: { [Op.in]: ['Entregado', 'Listo', 'En Cocina'] } },
      include: [
        { model: Receta },
        { model: DetallePedido, include: [{ model: Receta, as: 'Receta' }] },
      ],
      order: [['fecha_entrega', 'ASC']],
    });

    const totalProducido = pedidos.length;
    const producidosPorReceta = {};
    for (const p of pedidos) {
      const detalles = p.DetallePedidos || p.pedido_detalles || [];
      if (detalles.length > 0) {
        for (const d of detalles) {
          const nombre = d.Receta?.nombre_receta || 'Sin receta';
          const unidades = redondear2(parseFloat(d.cantidad) || 1);
          producidosPorReceta[nombre] = redondear2((producidosPorReceta[nombre] || 0) + unidades);
        }
      } else {
        const nombre = p.Receta?.nombre_receta || 'Sin receta';
        producidosPorReceta[nombre] = (producidosPorReceta[nombre] || 0) + 1;
      }
    }

    res.json({
      status: 'success',
      data: {
        totalProducido,
        producidosPorReceta,
        pedidos,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de producción' });
  }
};

exports.mermas = async (req, res) => {
  try {
    const hoy = hoyVET();
    const lotesVencidos = await LoteIngrediente.findAll({
      where: {
        fecha_venc: { [Op.lt]: hoy },
        cantidad_actual: { [Op.gt]: 0 },
      },
      include: [{ model: Ingrediente }],
      order: [['fecha_venc', 'DESC']],
    });

    const requiereTasa = lotesVencidos.some(
      (l) => l.precio_compra_unitario != null && (l.moneda === 'Bs' || l.moneda === 'EUR')
    );
    let tasaUsd = null;
    let tasaEur = null;
    if (requiereTasa) {
      const tasaReg = await obtenerTasaVigente();
      tasaUsd = tasaReg && parseFloat(tasaReg.valor_bs_por_usd) > 0
        ? parseFloat(tasaReg.valor_bs_por_usd)
        : null;
      tasaEur = tasaReg && parseFloat(tasaReg.valor_bs_por_eur) > 0
        ? parseFloat(tasaReg.valor_bs_por_eur)
        : null;
    }

    const mermaTotal = redondear2(
      lotesVencidos.reduce((sum, l) => sum + parseFloat(l.cantidad_actual), 0)
    );
    const mermaValorUsd = lotesVencidos.reduce((sum, l) => {
      if (l.precio_compra_unitario != null) {
        const monto = parseFloat(l.cantidad_actual) * parseFloat(l.precio_compra_unitario);
        return sum + convertirAUsd(monto, l.moneda || 'USD', tasaUsd, tasaEur);
      }
      return sum;
    }, 0);

    res.json({
      status: 'success',
      data: {
        totalLotesVencidos: lotesVencidos.length,
        mermaTotal,
        mermaValorEstimado: redondear2(mermaValorUsd),
        lotes: lotesVencidos,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de mermas' });
  }
};

exports.trazabilidad = async (req, res) => {
  try {
    const { ingrediente, pedido, limit = 50 } = req.query;
    const where = {};
    if (ingrediente) where.id_ingrediente = Number(ingrediente);
    if (pedido) where.id_pedido = Number(pedido);

    const limitNum = Math.min(200, Math.max(1, Number(limit) || 50));

    const consumos = await ConsumoLote.findAll({
      where,
      include: [
        { model: Ingrediente },
        { model: LoteIngrediente },
        { model: Pedido, attributes: ['id_pedido', 'id_cliente', 'fecha_entrega'] },
      ],
      order: [['created_at', 'DESC'], ['id_consumo', 'DESC']],
      limit: limitNum,
    });

    const fechaConsumoDe = (c) => c.createdAt || c.created_at;
    const lotesDeSuPropiaOperacion = new Map();
    for (const c of consumos) {
      const key = `${c.id_pedido ?? 'ajuste'}|${c.id_ingrediente}|${fechaConsumoDe(c)}`;
      if (!lotesDeSuPropiaOperacion.has(key)) {
        lotesDeSuPropiaOperacion.set(key, new Set());
      }
      lotesDeSuPropiaOperacion.get(key).add(c.id_lote);
    }

    const lotesPorIngrediente = new Map();
    const ultimaConsumoPorLote = new Map();
    const ingredienteIds = [...new Set(consumos.map((c) => c.id_ingrediente))];
    if (ingredienteIds.length > 0) {
      const todosLosLotes = await LoteIngrediente.findAll({
        where: { id_ingrediente: { [Op.in]: ingredienteIds } },
        order: [['fecha_venc', 'ASC']],
      });

      const lotesAgotadosIds = [];
      for (const lote of todosLosLotes) {
        if (!lotesPorIngrediente.has(lote.id_ingrediente)) {
          lotesPorIngrediente.set(lote.id_ingrediente, []);
        }
        lotesPorIngrediente.get(lote.id_ingrediente).push(lote);
        if (parseFloat(lote.cantidad_actual) <= 0) {
          lotesAgotadosIds.push(lote.id_lote);
        }
      }

      // Para lotes hoy en 0, solo tenían stock al momento de `c` si tuvieron algún consumo posterior a `c`
      if (lotesAgotadosIds.length > 0 && sequelize?.fn) {
        const ultimosConsumos = await ConsumoLote.findAll({
          attributes: [
            'id_lote',
            [sequelize.fn('MAX', sequelize.col('created_at')), 'ultimo_consumo'],
          ],
          where: { id_lote: { [Op.in]: lotesAgotadosIds } },
          group: ['id_lote'],
          raw: true,
        });
        for (const u of ultimosConsumos) {
          if (u.ultimo_consumo) {
            ultimaConsumoPorLote.set(Number(u.id_lote), new Date(u.ultimo_consumo).getTime());
          }
        }
      }
    }

    const registros = consumos.map((c) => {
      const fechaConsumo = fechaConsumoDe(c);
      const fechaConsumoMs = new Date(fechaConsumo).getTime();
      const fechaConsumoISO = fechaVETDe(fechaConsumo);
      const key = `${c.id_pedido ?? 'ajuste'}|${c.id_ingrediente}|${fechaConsumo}`;
      const mismosDelPedido = lotesDeSuPropiaOperacion.get(key) || new Set();
      const losLotes = lotesPorIngrediente.get(c.id_ingrediente) || [];
      const vencConsumido = c.LoteIngrediente?.fecha_venc ? String(c.LoteIngrediente.fecha_venc).slice(0, 10) : null;

      const masAntiguosDisponibles = vencConsumido
        ? losLotes.filter((l) => {
            if (mismosDelPedido.has(l.id_lote) || l.id_lote === c.id_lote) return false;
            const vencLote = String(l.fecha_venc).slice(0, 10);
            const ingresoLote = String(l.fecha_ingreso).slice(0, 10);
            // Debe vencer antes que el consumido, NO estar ya vencido al consumo, y haber ingresado antes/ese día
            if (vencLote >= vencConsumido) return false;
            if (vencLote < fechaConsumoISO) return false;
            if (ingresoLote > fechaConsumoISO) return false;
            // Debe haber tenido stock disponible en el momento del consumo
            if (parseFloat(l.cantidad_actual) > 0) return true;
            const ultimoConsumoMs = ultimaConsumoPorLote.get(Number(l.id_lote));
            return Boolean(ultimoConsumoMs && ultimoConsumoMs > fechaConsumoMs);
          })
        : [];

      return {
        id_consumo: c.id_consumo,
        ingrediente: c.Ingrediente?.nombre_ing || `ID ${c.id_ingrediente}`,
        cantidad_consumida: parseFloat(c.cantidad_consumida),
        lote: c.LoteIngrediente ? {
          id_lote: c.LoteIngrediente.id_lote,
          fecha_ingreso: c.LoteIngrediente.fecha_ingreso,
          fecha_venc: c.LoteIngrediente.fecha_venc,
        } : null,
        pedido: c.Pedido ? { id_pedido: c.Pedido.id_pedido } : null,
        fecha_consumo: fechaConsumo,
        fefo: masAntiguosDisponibles.length === 0,
        lotes_mas_antiguos_omitidos: masAntiguosDisponibles.map((l) => l.id_lote),
      };
    });

    const totalConsumido = registros.reduce((s, r) => s + r.cantidad_consumida, 0);
    const violacionesFEFO = registros.filter((r) => !r.fefo).length;

    res.json({
      status: 'success',
      data: {
        totalRegistros: registros.length,
        totalConsumido: redondear2(totalConsumido),
        violacionesFEFO,
        registros,
      },
    });
  } catch (error) {
    console.error('Error trazabilidad:', error);
    res.status(500).json({ status: 'error', message: 'Error al generar trazabilidad FEFO' });
  }
};

exports.balancePedidos = async (req, res) => {
  try {
    const pedidos = await Pedido.findAll({
      where: { estado_entrega: { [Op.ne]: 'Cancelado' } },
    });

    const totales = pedidos.reduce(
      (acc, p) => {
        acc.totalVentas += parseFloat(p.costo_total || 0);
        acc.totalAbonado += parseFloat(p.monto_abonado || 0);
        if (p.estado_pago === 'Pendiente') acc.pendientes++;
        else if (p.estado_pago === 'Abonado') acc.abonados++;
        else if (p.estado_pago === 'Pagado') acc.pagados++;
        return acc;
      },
      { totalVentas: 0, totalAbonado: 0, pendientes: 0, abonados: 0, pagados: 0 }
    );

    res.json({
      status: 'success',
      data: {
        ...totales,
        totalVentas: redondear2(totales.totalVentas),
        totalAbonado: redondear2(totales.totalAbonado),
        balancePendiente: redondear2(totales.totalVentas - totales.totalAbonado),
        totalPedidos: pedidos.length,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al generar reporte de balances' });
  }
};

exports.cierreCaja = async (req, res) => {
  try {
    const fechaStr = req.query?.fecha ? String(req.query.fecha).trim() : hoyVET();
    if (!FECHA_ISO_RE.test(fechaStr) || Number.isNaN(new Date(`${fechaStr}T00:00:00Z`).getTime())) {
      return res.status(400).json({ status: 'error', message: 'Formato de fecha inválido (use YYYY-MM-DD)' });
    }

    // Día calendario en America/Caracas (UTC-04:00, sin horario de verano)
    const inicioDia = new Date(`${fechaStr}T00:00:00.000-04:00`);
    const finDia = new Date(`${fechaStr}T23:59:59.999-04:00`);

    const pagos = await PagoPedido.findAll({
      where: { fecha_pago: { [Op.between]: [inicioDia, finDia] } },
      include: [
        {
          model: Pedido,
          attributes: ['id_pedido', 'costo_total', 'estado_pago'],
          include: [{ model: Cliente, attributes: ['nombre', 'apellido'] }],
        },
        { model: Usuario, attributes: ['nombre', 'apellido'] },
      ],
      order: [['fecha_pago', 'ASC'], ['id_pago', 'ASC']],
    });

    const agrupado = new Map();
    let totalUsd = 0;
    for (const p of pagos) {
      const metodo = p.metodo_pago || 'Otro';
      const moneda = p.moneda || 'USD';
      const key = `${metodo}|${moneda}`;
      const montoOrig = parseFloat(p.monto_original || 0);
      const montoUsd = parseFloat(p.monto_usd || 0);
      totalUsd += montoUsd;

      const acc = agrupado.get(key) || {
        metodo_pago: metodo,
        moneda,
        cantidad: 0,
        total_original: 0,
        total_usd: 0,
      };
      acc.cantidad += 1;
      acc.total_original = redondear2(acc.total_original + montoOrig);
      acc.total_usd = redondear2(acc.total_usd + montoUsd);
      agrupado.set(key, acc);
    }

    totalUsd = redondear2(totalUsd);
    const tasaReg = await obtenerTasaVigente();
    const tasaUsd = tasaReg && parseFloat(tasaReg.valor_bs_por_usd) > 0
      ? parseFloat(tasaReg.valor_bs_por_usd)
      : null;
    const totalBsEstimado = tasaUsd ? redondear2(totalUsd * tasaUsd) : null;

    res.json({
      status: 'success',
      data: {
        fecha: fechaStr,
        cantidad_pagos: pagos.length,
        total_usd: totalUsd,
        total_bs_estimado: totalBsEstimado,
        tasa_bcv: tasaUsd,
        por_metodo: [...agrupado.values()],
        pagos,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al generar cierre de caja' });
  }
};

exports.agendaProduccion = async (req, res) => {
  try {
    const hoy = hoyVET();
    const fechaInicio = req.query?.fecha_inicio ? String(req.query.fecha_inicio).trim() : hoy;
    const fechaFin = req.query?.fecha_fin ? String(req.query.fecha_fin).trim() : sumarDiasISO(hoy, 7);

    if (!FECHA_ISO_RE.test(fechaInicio) || !FECHA_ISO_RE.test(fechaFin)) {
      return res.status(400).json({ status: 'error', message: 'Formato de fecha inválido (use YYYY-MM-DD)' });
    }

    const pedidos = await Pedido.findAll({
      where: {
        estado_entrega: { [Op.in]: ['Por Preparar', 'En Cocina'] },
        fecha_entrega: { [Op.between]: [fechaInicio, fechaFin] },
      },
      include: [
        { model: Cliente, attributes: ['nombre', 'apellido'] },
        { model: Receta, attributes: ['id_receta', 'nombre_receta'] },
        { model: DetallePedido, include: [{ model: Receta, as: 'Receta', attributes: ['id_receta', 'nombre_receta'] }] },
      ],
      order: [['fecha_entrega', 'ASC'], ['id_pedido', 'ASC']],
    });

    const diasMap = new Map();
    const lineasTotales = [];

    for (const p of pedidos) {
      const fecha = String(p.fecha_entrega).slice(0, 10);
      if (!diasMap.has(fecha)) {
        diasMap.set(fecha, { fecha, pedidos: [] });
      }

      const detalles = p.DetallePedidos || p.pedido_detalles || [];
      const items = [];
      if (detalles.length > 0) {
        for (const d of detalles) {
          const cantidad = redondear2(parseFloat(d.cantidad) || 1);
          items.push({
            nombre_receta: d.Receta?.nombre_receta || `Receta #${d.id_receta}`,
            cantidad,
          });
          if (d.id_receta) {
            lineasTotales.push({ id_receta: d.id_receta, cantidad });
          }
        }
      } else if (p.id_receta) {
        items.push({
          nombre_receta: p.Receta?.nombre_receta || `Receta #${p.id_receta}`,
          cantidad: 1,
        });
        lineasTotales.push({ id_receta: p.id_receta, cantidad: 1 });
      }

      const clienteNombre = p.Cliente
        ? `${p.Cliente.nombre || ''} ${p.Cliente.apellido || ''}`.trim()
        : 'Sin cliente';

      diasMap.get(fecha).pedidos.push({
        id_pedido: p.id_pedido,
        cliente: clienteNombre,
        estado_entrega: p.estado_entrega,
        costo_total: redondear2(parseFloat(p.costo_total) || 0),
        items,
      });
    }

    const requerimientos = await FIFOService.agregarRequerimientosDeLineas(lineasTotales, { strict: false });
    const insumosConsolidados = [];

    if (requerimientos.size > 0) {
      const ingredientIds = [...requerimientos.keys()];
      const stockTotales = await LoteIngrediente.findAll({
        attributes: [
          'id_ingrediente',
          [sequelize.fn('SUM', sequelize.col('cantidad_actual')), 'total_stock'],
        ],
        where: {
          id_ingrediente: { [Op.in]: ingredientIds },
          cantidad_actual: { [Op.gt]: 0 },
          fecha_venc: { [Op.gte]: hoy },
        },
        group: ['id_ingrediente'],
        raw: true,
      });

      const stockMap = new Map(
        stockTotales.map((s) => [Number(s.id_ingrediente), redondear2(parseFloat(s.total_stock || 0))])
      );

      for (const [idIngrediente, reqIng] of requerimientos.entries()) {
        const disponible = stockMap.get(Number(idIngrediente)) || 0;
        const faltante = redondear2(Math.max(0, reqIng.cantidad - disponible));
        insumosConsolidados.push({
          id_ingrediente: idIngrediente,
          nombre_ing: reqIng.nombre,
          unidad_medida: reqIng.unidad,
          requerido: reqIng.cantidad,
          disponible,
          faltante,
          suficiente: disponible >= reqIng.cantidad,
        });
      }
    }

    res.json({
      status: 'success',
      data: {
        fecha_inicio: fechaInicio,
        fecha_fin: fechaFin,
        total_pedidos: pedidos.length,
        dias: [...diasMap.values()],
        insumos_consolidados: insumosConsolidados,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al generar agenda de producción' });
  }
};
