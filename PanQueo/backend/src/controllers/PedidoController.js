const { Pedido, Cliente, Receta, DetallePedido, PagoPedido, Usuario } = require('../models');
const FIFOService = require('../services/FIFOService');
const TasaCambioService = require('../services/TasaCambioService');
const sequelize = require('../config/database');

const ESTADOS_ENTREGA = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'];
const ESTADOS_PAGO = ['Pendiente', 'Abonado', 'Pagado'];
const MONEDAS_PAGO = new Set(['USD', 'Bs', 'EUR']);
const TRANSICIONES_VALIDAS = {
  'Por Preparar': 'En Cocina',
  'En Cocina': 'Listo',
  Listo: 'Entregado',
};
const ROLES_VALIDOS = new Set(['admin', 'desarrollador', 'cocinero', 'vendedor']);

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const redondear2 = (n) => Math.round(n * 100) / 100;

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

exports.listar = async (req, res) => {
  try {
    const { estado_entrega, estado_pago, page = 1, limit = 20 } = req.query;
    const where = {};

    if (estado_entrega) where.estado_entrega = estado_entrega;
    if (estado_pago) where.estado_pago = estado_pago;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));

    const pedidos = await Pedido.findAndCountAll({
      where,
      include: [{ model: Cliente, attributes: ['nombre', 'apellido', 'cedula'] }],
      limit: limitNum,
      offset: (pageNum - 1) * limitNum,
      order: [['fecha_pedido', 'DESC'], ['id_pedido', 'DESC']],
    });

    res.json({ status: 'success', data: { pedidos: pedidos.rows, total: pedidos.count } });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar pedidos' });
  }
};

exports.obtener = async (req, res) => {
  try {
    const pedido = await Pedido.findByPk(req.params.id, {
      include: [
        { model: Cliente },
        { model: DetallePedido, include: [{ model: Receta, as: 'Receta', attributes: ['nombre_receta'] }] },
      ],
      order: [[DetallePedido, 'id_detalle', 'ASC']],
    });
    if (!pedido) {
      return res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
    }
    res.json({ status: 'success', data: pedido });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al obtener pedido' });
  }
};

exports.validarStock = async (req, res) => {
  try {
    const items = Array.isArray(req.body?.items)
      ? req.body.items
      : (Array.isArray(req.body?.detalles) ? req.body.detalles : null);

    if (!items || items.length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Debe enviar un arreglo de items con id_receta y cantidad',
      });
    }

    for (const item of items) {
      const idReceta = Number(item?.id_receta);
      const cantidad = parseFloat(item?.cantidad);
      if (!Number.isInteger(idReceta) || idReceta <= 0 || !Number.isFinite(cantidad) || cantidad <= 0) {
        return res.status(400).json({
          status: 'error',
          message: 'Cada item debe tener un id_receta válido y una cantidad mayor a cero',
        });
      }
    }

    const resultado = await FIFOService.verificarStockMultiReceta(items);
    res.json({ status: 'success', data: resultado });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al validar stock del pedido' });
  }
};

exports.crear = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const {
      id_cliente, fecha_entrega, detalles, costo_total,
      estado_pago, monto_abonado, es_delivery, direccion_delivery, observaciones,
    } = req.body;

    if (!id_cliente) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El ID del cliente es requerido' });
    }

    const hoy = hoyVET();
    const fechaEntregaISO = normalizarFechaISO(fecha_entrega);
    if (!fechaEntregaISO) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'La fecha de entrega es requerida y debe ser válida' });
    }
    if (fechaEntregaISO < hoy) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'La fecha de entrega no puede ser anterior a hoy' });
    }

    if (es_delivery && (!direccion_delivery || !String(direccion_delivery).trim())) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'La dirección de delivery es requerida' });
    }

    if (estado_pago !== undefined && !ESTADOS_PAGO.includes(estado_pago)) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Estado de pago inválido' });
    }

    const cliente = await Cliente.findByPk(id_cliente, { transaction });
    if (!cliente) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Cliente no encontrado' });
    }

    const items = Array.isArray(detalles) ? detalles : [];
    if (items.length === 0) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El pedido debe incluir al menos una receta' });
    }

    const idsRecetas = [...new Set(items.map((d) => d.id_receta))];
    if (idsRecetas.some((id) => !id)) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Cada detalle debe referenciar una receta válida' });
    }
    const recetas = await Receta.findAll({ where: { id_receta: idsRecetas }, transaction });
    if (recetas.length !== idsRecetas.length) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Una o más recetas no existen' });
    }

    let tienePreciosEnDetalles = false;
    for (const item of items) {
      const cantidad = parseFloat(item.cantidad);
      if (!Number.isFinite(cantidad) || cantidad <= 0) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: 'Cada detalle debe tener una cantidad mayor a cero' });
      }
      if (item.precio_unitario != null) {
        const precio = parseFloat(item.precio_unitario);
        if (!Number.isFinite(precio) || precio < 0) {
          await transaction.rollback();
          return res.status(400).json({ status: 'error', message: 'El precio unitario de cada detalle debe ser mayor o igual a cero' });
        }
        tienePreciosEnDetalles = true;
      }
    }

    // Fuente de verdad: si los detalles traen precios, el servidor calcula el total (evita manipulación del body)
    const costoCalculado = redondear2(
      items.reduce((sum, d) => sum + parseFloat(d.cantidad) * (parseFloat(d.precio_unitario) || 0), 0)
    );
    const costoBody = costo_total != null ? parseFloat(costo_total) : NaN;
    const costoFinal = tienePreciosEnDetalles
      ? costoCalculado
      : (Number.isFinite(costoBody) ? redondear2(costoBody) : costoCalculado);

    if (!Number.isFinite(costoFinal) || costoFinal < 0) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El costo total del pedido es inválido' });
    }

    // Validar y reconciliar estado_pago / monto_abonado
    let abonoFinal = 0;
    let pagoFinal = estado_pago || 'Pendiente';

    if (monto_abonado != null) {
      const abonoNum = parseFloat(monto_abonado);
      if (!Number.isFinite(abonoNum) || abonoNum < 0) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: 'Monto de abono inválido' });
      }
      if (abonoNum > costoFinal) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: 'El abono no puede superar el costo total del pedido' });
      }
      abonoFinal = redondear2(abonoNum);
    }

    if (pagoFinal === 'Pagado') {
      abonoFinal = costoFinal;
    } else if (monto_abonado != null) {
      if (costoFinal > 0 && abonoFinal >= costoFinal) {
        pagoFinal = 'Pagado';
        abonoFinal = costoFinal;
      } else if (abonoFinal > 0) {
        pagoFinal = 'Abonado';
      } else {
        pagoFinal = 'Pendiente';
        abonoFinal = 0;
      }
    } else if (pagoFinal === 'Abonado') {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Debe indicar un monto abonado mayor a cero para estado Abonado' });
    } else {
      abonoFinal = 0;
      pagoFinal = 'Pendiente';
    }

    const idRecetaUnica = idsRecetas.length === 1 ? idsRecetas[0] : null;

    // Siempre nace en 'Por Preparar' para impedir bypass del consumo FIFO
    const pedido = await Pedido.create(
      {
        id_cliente,
        id_receta: idRecetaUnica,
        fecha_pedido: hoy,
        fecha_entrega: fechaEntregaISO,
        costo_total: costoFinal,
        estado_entrega: 'Por Preparar',
        estado_pago: pagoFinal,
        monto_abonado: abonoFinal,
        es_delivery: Boolean(es_delivery),
        direccion_delivery: es_delivery ? String(direccion_delivery).trim() : null,
        observaciones: observaciones || null,
      },
      { transaction }
    );

    await DetallePedido.bulkCreate(
      items.map((d) => ({
        id_pedido: pedido.id_pedido,
        id_receta: d.id_receta,
        cantidad: parseFloat(d.cantidad),
        precio_unitario: d.precio_unitario != null ? parseFloat(d.precio_unitario) : null,
      })),
      { transaction }
    );

    await transaction.commit();

    const pedidoCompleto = await Pedido.findByPk(pedido.id_pedido, {
      include: [
        { model: Cliente, attributes: ['nombre', 'apellido', 'cedula'] },
        { model: DetallePedido, include: [{ model: Receta, as: 'Receta', attributes: ['nombre_receta'] }] },
      ],
    });
    res.status(201).json({ status: 'success', data: pedidoCompleto });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al crear pedido' });
  }
};

exports.cambiarEstado = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { estado_entrega, estado_pago, monto_abonado } = req.body;
    const rol = req.usuario?.rol;

    if (!ROLES_VALIDOS.has(rol)) {
      await transaction.rollback();
      return res.status(403).json({ status: 'error', code: 'NO_AUTORIZADO', message: 'No autorizado' });
    }

    if (estado_entrega !== undefined && !ESTADOS_ENTREGA.includes(estado_entrega)) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Estado de entrega inválido' });
    }
    if (estado_pago !== undefined && !ESTADOS_PAGO.includes(estado_pago)) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Estado de pago inválido' });
    }

    const pedido = await Pedido.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });

    if (!pedido) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
    }

    const cambiaPago = estado_pago !== undefined || monto_abonado !== undefined;
    const cambiaEntrega = estado_entrega !== undefined && estado_entrega !== pedido.estado_entrega;

    // RBAC por rol operativo sobre transiciones y pagos
    if (rol === 'vendedor') {
      if (estado_entrega !== undefined) {
        const esEntregaValidaVendedor = pedido.estado_entrega === 'Listo' && estado_entrega === 'Entregado';
        if (cambiaEntrega && !esEntregaValidaVendedor) {
          await transaction.rollback();
          return res.status(403).json({
            status: 'error',
            code: 'NO_AUTORIZADO',
            message: 'Un vendedor solo puede actualizar pagos o marcar pedidos Listos como Entregados',
          });
        }
        if (!cambiaEntrega && !cambiaPago && estado_entrega !== 'Entregado') {
          await transaction.rollback();
          return res.status(403).json({
            status: 'error',
            code: 'NO_AUTORIZADO',
            message: 'Un vendedor solo puede actualizar pagos o marcar pedidos Listos como Entregados',
          });
        }
      }
    } else if (rol === 'cocinero') {
      if (cambiaPago) {
        await transaction.rollback();
        return res.status(403).json({
          status: 'error',
          code: 'NO_AUTORIZADO',
          message: 'Un cocinero no está autorizado para modificar el estado de pago',
        });
      }
      if (estado_entrega !== undefined) {
        const esTransicionCocina =
          (pedido.estado_entrega === 'Por Preparar' && estado_entrega === 'En Cocina') ||
          (pedido.estado_entrega === 'En Cocina' && estado_entrega === 'Listo');
        if (!esTransicionCocina) {
          await transaction.rollback();
          return res.status(403).json({
            status: 'error',
            code: 'NO_AUTORIZADO',
            message: 'Un cocinero solo puede avanzar pedidos de Por Preparar a En Cocina y de En Cocina a Listo',
          });
        }
      }
    }

    // Máquina de estados estricta: Por Preparar -> En Cocina -> Listo -> Entregado
    if (estado_entrega === 'En Cocina' && pedido.estado_entrega === 'En Cocina') {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'El pedido ya se encuentra "En Cocina": los ingredientes ya fueron descontados (FIFO).',
      });
    }

    if (cambiaEntrega) {
      if (TRANSICIONES_VALIDAS[pedido.estado_entrega] !== estado_entrega) {
        await transaction.rollback();
        return res.status(400).json({
          status: 'error',
          message: `Transición de estado inválida: "${pedido.estado_entrega}" -> "${estado_entrega}"`,
        });
      }

      if (estado_entrega === 'En Cocina') {
        try {
          const usuarioId = req.usuario?.id_usuario ?? req.user?.id;
          await FIFOService.consumirIngredientes(pedido.id_pedido, {
            transaction,
            pedido,
            skipPedidoSave: true,
            ...(usuarioId != null ? { usuarioId } : {}),
          });
        } catch (fifoError) {
          await transaction.rollback();
          return res.status(400).json({ status: 'error', message: fifoError.message });
        }
      }

      pedido.estado_entrega = estado_entrega;
    }

    // Coherencia estricta de pagos
    const costoTotal = redondear2(parseFloat(pedido.costo_total) || 0);

    if (monto_abonado != null) {
      const abono = parseFloat(monto_abonado);
      if (!Number.isFinite(abono) || abono < 0) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: 'Monto de abono inválido' });
      }
      if (abono > costoTotal) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: 'El abono no puede superar el costo total del pedido' });
      }

      if (estado_pago === 'Pagado') {
        pedido.estado_pago = 'Pagado';
        pedido.monto_abonado = costoTotal;
      } else {
        pedido.monto_abonado = redondear2(abono);
        if (costoTotal > 0 && pedido.monto_abonado >= costoTotal) {
          pedido.estado_pago = 'Pagado';
          pedido.monto_abonado = costoTotal;
        } else if (pedido.monto_abonado > 0) {
          pedido.estado_pago = 'Abonado';
        } else {
          pedido.estado_pago = 'Pendiente';
        }
      }
    } else if (estado_pago) {
      if (estado_pago === 'Pagado') {
        pedido.estado_pago = 'Pagado';
        pedido.monto_abonado = costoTotal;
      } else if (estado_pago === 'Pendiente') {
        pedido.estado_pago = 'Pendiente';
        pedido.monto_abonado = 0;
      } else if (estado_pago === 'Abonado') {
        if (parseFloat(pedido.monto_abonado) <= 0) {
          await transaction.rollback();
          return res.status(400).json({
            status: 'error',
            message: 'Debe indicar un monto abonado mayor a cero para estado Abonado',
          });
        }
        pedido.estado_pago = 'Abonado';
      }
    }

    await pedido.save({ transaction });
    await transaction.commit();
    res.json({ status: 'success', data: pedido });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al actualizar estado' });
  }
};

exports.listarPagos = async (req, res) => {
  try {
    const pedido = await Pedido.findByPk(req.params.id);
    if (!pedido) {
      return res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
    }

    const pagos = await PagoPedido.findAll({
      where: { id_pedido: pedido.id_pedido },
      include: [{ model: Usuario, attributes: ['nombre', 'apellido'] }],
      order: [['fecha_pago', 'ASC'], ['id_pago', 'ASC']],
    });

    const totalAbonadoUsd = pagos.length > 0
      ? redondear2(pagos.reduce((sum, p) => sum + parseFloat(p.monto_usd || 0), 0))
      : redondear2(parseFloat(pedido.monto_abonado || 0));
    const costoTotal = redondear2(parseFloat(pedido.costo_total || 0));
    const saldoPendienteUsd = redondear2(Math.max(0, costoTotal - totalAbonadoUsd));

    res.json({
      status: 'success',
      data: {
        pagos,
        total_abonado_usd: totalAbonadoUsd,
        saldo_pendiente_usd: saldoPendienteUsd,
      },
    });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar pagos del pedido' });
  }
};

exports.registrarPago = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const {
      monto,
      moneda = 'USD',
      metodo_pago,
      referencia,
      observaciones,
    } = req.body || {};

    const montoNum = parseFloat(monto);
    if (!Number.isFinite(montoNum) || montoNum <= 0) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El monto debe ser mayor a cero' });
    }

    const monedaNorm = String(moneda || 'USD').trim();
    if (!MONEDAS_PAGO.has(monedaNorm)) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'Moneda inválida (use USD, Bs o EUR)' });
    }

    const metodoNorm = String(metodo_pago || '').trim();
    if (!metodoNorm) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El método de pago es requerido' });
    }

    let montoUsd = redondear2(montoNum);
    let tasaBcvUsada = null;

    if (monedaNorm === 'Bs' || monedaNorm === 'EUR') {
      const tasaReg = await TasaCambioService.obtenerTasaVigente();
      const tasaUsd = tasaReg ? parseFloat(tasaReg.valor_bs_por_usd) : NaN;
      const tasaEur = tasaReg ? parseFloat(tasaReg.valor_bs_por_eur) : NaN;

      if (monedaNorm === 'Bs') {
        if (!Number.isFinite(tasaUsd) || tasaUsd <= 0) {
          await transaction.rollback();
          return res.status(400).json({
            status: 'error',
            message: 'No existe tasa BCV vigente para convertir Bs a USD',
          });
        }
        tasaBcvUsada = tasaUsd;
        montoUsd = redondear2(montoNum / tasaUsd);
      } else {
        if (!Number.isFinite(tasaUsd) || tasaUsd <= 0 || !Number.isFinite(tasaEur) || tasaEur <= 0) {
          await transaction.rollback();
          return res.status(400).json({
            status: 'error',
            message: 'No existe tasa BCV vigente (USD/EUR) para convertir EUR a USD',
          });
        }
        tasaBcvUsada = tasaEur;
        montoUsd = redondear2(montoNum * (tasaEur / tasaUsd));
      }
    }

    const pedido = await Pedido.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    if (!pedido) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
    }
    if (pedido.estado_entrega === 'Cancelado') {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'No se pueden registrar pagos en un pedido Cancelado',
      });
    }

    const pago = await PagoPedido.create(
      {
        id_pedido: pedido.id_pedido,
        monto_usd: montoUsd,
        monto_original: redondear2(montoNum),
        moneda: monedaNorm,
        tasa_bcv_usada: tasaBcvUsada,
        metodo_pago: metodoNorm,
        referencia: referencia ? String(referencia).trim() : null,
        observaciones: observaciones ? String(observaciones).trim() : null,
        usuario_id: req.usuario?.id_usuario ?? req.user?.id ?? null,
        fecha_pago: new Date(),
      },
      { transaction }
    );

    const todosPagos = await PagoPedido.findAll({
      where: { id_pedido: pedido.id_pedido },
      attributes: ['monto_usd'],
      transaction,
    });
    const totalAbonado = redondear2(
      todosPagos.reduce((sum, p) => sum + parseFloat(p.monto_usd || 0), 0)
    );
    const costoTotal = redondear2(parseFloat(pedido.costo_total) || 0);

    // Respeta CHECK (monto_abonado <= costo_total) en PostgreSQL; el detalle exacto queda en pagos_pedido
    pedido.monto_abonado = costoTotal > 0 ? redondear2(Math.min(totalAbonado, costoTotal)) : 0;
    if (totalAbonado >= costoTotal && (costoTotal > 0 || totalAbonado > 0)) {
      pedido.estado_pago = 'Pagado';
    } else if (totalAbonado > 0) {
      pedido.estado_pago = 'Abonado';
    } else {
      pedido.estado_pago = 'Pendiente';
    }

    await pedido.save({ transaction });
    await transaction.commit();

    res.status(201).json({
      status: 'success',
      data: {
        pago,
        pedido: {
          id_pedido: pedido.id_pedido,
          monto_abonado: parseFloat(pedido.monto_abonado),
          estado_pago: pedido.estado_pago,
          costo_total: parseFloat(pedido.costo_total),
        },
      },
    });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al registrar pago del pedido' });
  }
};

exports.cancelar = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { reintegrar_inventario = true, motivo = '' } = req.body || {};

    const pedido = await Pedido.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });
    if (!pedido) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Pedido no encontrado' });
    }
    if (pedido.estado_entrega === 'Cancelado' || pedido.estado_entrega === 'Entregado') {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: `No se puede cancelar un pedido en estado "${pedido.estado_entrega}"`,
      });
    }

    const resultadoFifo = await FIFOService.revertirConsumoPedido(pedido.id_pedido, {
      transaction,
      reintegrar: reintegrar_inventario !== false,
      motivo: String(motivo || '').trim(),
      usuarioId: req.usuario?.id_usuario ?? req.user?.id ?? null,
    });

    pedido.estado_entrega = 'Cancelado';
    await pedido.save({ transaction });
    await transaction.commit();

    res.json({
      status: 'success',
      message: 'Pedido cancelado correctamente',
      data: {
        pedido,
        reintegrado: resultadoFifo.reintegrado,
        lotes_afectados: resultadoFifo.lotes_afectados,
      },
    });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al cancelar pedido' });
  }
};
