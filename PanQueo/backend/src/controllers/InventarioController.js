const { Op } = require('sequelize');
const { Ingrediente, LoteIngrediente, MovimientoInventario, Usuario } = require('../models');
const AlertasService = require('../services/AlertasService');
const sequelize = require('../config/database');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const redondear2 = (n) => Math.round(n * 100) / 100;
const MONEDAS_VALIDAS = new Set(['Bs', 'USD']);

const normalizarFechaISO = (valor) => {
  if (!valor) return null;
  const str = String(valor).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const d = new Date(`${str}T00:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : str;
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().slice(0, 10);
};

const pickDefined = (source, keys) => {
  const out = {};
  for (const k of keys) {
    if (source[k] !== undefined) out[k] = source[k];
  }
  return out;
};

exports.listarIngredientes = async (req, res) => {
  try {
    const { categoria, search } = req.query;
    const where = {};

    if (categoria) where.categoria = categoria;
    if (search) {
      where.nombre_ing = { [Op.iLike]: `%${search}%` };
    }

    const ingredientes = await Ingrediente.findAll({
      where,
      order: [['nombre_ing', 'ASC']],
    });

    const hoy = hoyVET();

    // Stock útil por ingrediente (excluye lotes vencidos)
    const agregadosUtiles = await LoteIngrediente.findAll({
      attributes: [
        'id_ingrediente',
        [sequelize.fn('SUM', sequelize.col('cantidad_actual')), 'stock_actual'],
      ],
      where: {
        cantidad_actual: { [Op.gt]: 0 },
        fecha_venc: { [Op.gte]: hoy },
      },
      group: ['id_ingrediente'],
      raw: true,
    });
    const stockMap = new Map(
      agregadosUtiles.map((a) => [Number(a.id_ingrediente), redondear2(parseFloat(a.stock_actual) || 0)]),
    );

    const agregadosVencidos = await LoteIngrediente.findAll({
      attributes: [
        'id_ingrediente',
        [sequelize.fn('SUM', sequelize.col('cantidad_actual')), 'stock_vencido'],
      ],
      where: {
        cantidad_actual: { [Op.gt]: 0 },
        fecha_venc: { [Op.lt]: hoy },
      },
      group: ['id_ingrediente'],
      raw: true,
    });
    const vencidoMap = new Map(
      agregadosVencidos.map((a) => [Number(a.id_ingrediente), redondear2(parseFloat(a.stock_vencido) || 0)]),
    );

    const data = ingredientes.map((i) => ({
      ...i.get({ plain: true }),
      stock_actual: stockMap.get(Number(i.id_ingrediente)) || 0,
      stock_vencido: vencidoMap.get(Number(i.id_ingrediente)) || 0,
    }));

    res.json({ status: 'success', data });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar ingredientes' });
  }
};

exports.obtenerIngrediente = async (req, res) => {
  try {
    const ingrediente = await Ingrediente.findByPk(req.params.id, {
      include: [
        { model: LoteIngrediente },
      ],
      order: [[LoteIngrediente, 'fecha_venc', 'ASC']],
    });

    if (!ingrediente) {
      return res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
    }

    const hoy = hoyVET();
    const data = ingrediente.get({ plain: true });
    const lotes = data.LoteIngredientes || [];

    data.stock_actual = redondear2(
      lotes
        .filter((l) => parseFloat(l.cantidad_actual || 0) > 0 && String(l.fecha_venc).slice(0, 10) >= hoy)
        .reduce((sum, l) => sum + parseFloat(l.cantidad_actual || 0), 0),
    );
    data.stock_vencido = redondear2(
      lotes
        .filter((l) => parseFloat(l.cantidad_actual || 0) > 0 && String(l.fecha_venc).slice(0, 10) < hoy)
        .reduce((sum, l) => sum + parseFloat(l.cantidad_actual || 0), 0),
    );

    res.json({ status: 'success', data });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al obtener ingrediente' });
  }
};

exports.crearIngrediente = async (req, res) => {
  try {
    const payload = pickDefined(req.body, ['nombre_ing', 'stock_minimo', 'unidad_medida', 'id_proveedor', 'categoria']);
    if (!payload.nombre_ing || !String(payload.nombre_ing).trim()) {
      return res.status(400).json({ status: 'error', message: 'El nombre del ingrediente es requerido' });
    }
    if (!payload.unidad_medida || !String(payload.unidad_medida).trim()) {
      return res.status(400).json({ status: 'error', message: 'La unidad de medida es requerida' });
    }
    if (payload.stock_minimo != null) {
      const min = parseFloat(payload.stock_minimo);
      if (!Number.isFinite(min) || min < 0) {
        return res.status(400).json({ status: 'error', message: 'El stock mínimo debe ser mayor o igual a cero' });
      }
      payload.stock_minimo = min;
    }

    const ingrediente = await Ingrediente.create(payload);
    res.status(201).json({ status: 'success', data: ingrediente });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al crear ingrediente' });
  }
};

exports.listarLotes = async (req, res) => {
  try {
    const { id_ingrediente } = req.query;
    const where = {};
    if (id_ingrediente) where.id_ingrediente = id_ingrediente;

    const lotes = await LoteIngrediente.findAll({
      where,
      include: [{ model: Ingrediente }],
      order: [['fecha_venc', 'ASC']],
    });

    res.json({ status: 'success', data: lotes });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar lotes' });
  }
};

exports.crearLote = async (req, res) => {
  try {
    const {
      id_ingrediente,
      cantidad_actual,
      fecha_ingreso,
      fecha_venc,
      precio_compra_unitario,
      moneda,
    } = req.body;

    const cantidadNum = parseFloat(cantidad_actual);
    if (!Number.isFinite(cantidadNum) || cantidadNum <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'La cantidad inicial del lote debe ser mayor a cero',
      });
    }

    const fechaIngresoISO = normalizarFechaISO(fecha_ingreso);
    const fechaVencISO = normalizarFechaISO(fecha_venc);
    if (!fechaIngresoISO || !fechaVencISO) {
      return res.status(400).json({
        status: 'error',
        message: 'Las fechas de ingreso y vencimiento son requeridas y deben ser válidas',
      });
    }

    if (fechaVencISO < fechaIngresoISO) {
      return res.status(400).json({
        status: 'error',
        message: 'La fecha de vencimiento debe ser posterior a la fecha de ingreso',
      });
    }

    if (moneda !== undefined && !MONEDAS_VALIDAS.has(moneda)) {
      return res.status(400).json({
        status: 'error',
        message: 'Moneda inválida (use Bs o USD)',
      });
    }

    if (precio_compra_unitario != null) {
      const precio = parseFloat(precio_compra_unitario);
      if (!Number.isFinite(precio) || precio < 0) {
        return res.status(400).json({
          status: 'error',
          message: 'El precio de compra unitario debe ser mayor o igual a cero',
        });
      }
    }

    const payload = {
      id_ingrediente,
      cantidad_actual: cantidadNum,
      cantidad_inicial: cantidadNum,
      fecha_ingreso: fechaIngresoISO,
      fecha_venc: fechaVencISO,
    };
    if (precio_compra_unitario !== undefined) payload.precio_compra_unitario = precio_compra_unitario;
    if (moneda !== undefined) payload.moneda = moneda;

    const lote = await LoteIngrediente.create(payload);

    res.status(201).json({ status: 'success', data: lote });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al crear lote' });
  }
};

exports.ajustarInventario = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { id_lote, nueva_cantidad, motivo } = req.body;
    const nuevaCantidadNum = parseFloat(nueva_cantidad);

    if (!Number.isFinite(nuevaCantidadNum) || nuevaCantidadNum < 0) {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'La nueva cantidad debe ser un número mayor o igual a cero',
      });
    }

    const lote = await LoteIngrediente.findByPk(id_lote, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    if (!lote) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Lote no encontrado' });
    }

    const cantidadInicial = parseFloat(lote.cantidad_inicial);
    if (nuevaCantidadNum > cantidadInicial) {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'La nueva cantidad no puede superar la cantidad inicial del lote',
      });
    }

    const cantidadAnterior = parseFloat(lote.cantidad_actual);
    const delta = redondear2(nuevaCantidadNum - cantidadAnterior);
    const diferencia = Math.abs(cantidadAnterior - nuevaCantidadNum);
    const porcentajeDiferencia = cantidadInicial > 0 ? (diferencia / cantidadInicial) * 100 : 0;

    lote.cantidad_actual = nuevaCantidadNum;
    await lote.save({ transaction });

    if (MovimientoInventario?.create) {
      await MovimientoInventario.create({
        id_ingrediente: lote.id_ingrediente,
        id_lote: lote.id_lote,
        id_pedido: null,
        tipo: 'ajuste',
        cantidad_delta: delta,
        stock_resultante: nuevaCantidadNum,
        motivo: motivo != null && String(motivo).trim() ? String(motivo).trim() : null,
        usuario_id: req.usuario?.id_usuario ?? req.user?.id ?? null,
      }, { transaction });
    }

    await transaction.commit();

    res.json({
      status: 'success',
      data: {
        lote,
        anomalia: porcentajeDiferencia > 20 ? {
          tipo: 'AJUSTE_SIGNIFICATIVO',
          mensaje: `Ajuste de ${diferencia.toFixed(2)} unidades (${porcentajeDiferencia.toFixed(1)}% del total)`,
        } : null,
      },
    });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al ajustar inventario' });
  }
};

exports.actualizarIngrediente = async (req, res) => {
  try {
    const ingrediente = await Ingrediente.findByPk(req.params.id);
    if (!ingrediente) {
      return res.status(404).json({ status: 'error', message: 'Ingrediente no encontrado' });
    }
    const payload = pickDefined(req.body, ['nombre_ing', 'stock_minimo', 'unidad_medida', 'id_proveedor', 'categoria']);
    if (payload.stock_minimo != null) {
      const min = parseFloat(payload.stock_minimo);
      if (!Number.isFinite(min) || min < 0) {
        return res.status(400).json({ status: 'error', message: 'El stock mínimo debe ser mayor o igual a cero' });
      }
      payload.stock_minimo = min;
    }

    await ingrediente.update(payload);
    res.json({ status: 'success', data: ingrediente });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al actualizar ingrediente' });
  }
};

exports.alertas = async (req, res) => {
  try {
    const alertasVencimiento = await AlertasService.getAlertasVencimiento();
    const stockBajo = await AlertasService.getStockBajo();

    res.json({
      status: 'success',
      data: {
        proximosAVencer: alertasVencimiento,
        stockBajo,
        totalAlertas: alertasVencimiento.length + stockBajo.length,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al obtener alertas' });
  }
};

exports.listarMovimientos = async (req, res) => {
  try {
    const { id_ingrediente, limit = 50 } = req.query || {};
    const where = {};
    if (id_ingrediente) where.id_ingrediente = Number(id_ingrediente);

    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 50));

    const movimientos = await MovimientoInventario.findAll({
      where,
      include: [
        { model: Ingrediente, attributes: ['nombre_ing', 'unidad_medida'] },
        { model: Usuario, attributes: ['nombre', 'apellido'] },
      ],
      order: [['created_at', 'DESC'], ['id_movimiento', 'DESC']],
      limit: limitNum,
    });

    res.json({ status: 'success', data: { movimientos } });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar movimientos de inventario' });
  }
};
