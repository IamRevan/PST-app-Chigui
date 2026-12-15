const { ListaCompra, DetalleListaCompra, Ingrediente, LoteIngrediente, MovimientoInventario } = require('../models');
const sequelize = require('../config/database');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const sumarMesesISO = (fechaISO, meses) => {
  const fecha = new Date(`${fechaISO}T00:00:00Z`);
  fecha.setUTCMonth(fecha.getUTCMonth() + meses);
  return fecha.toISOString().slice(0, 10);
};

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

const validarDetalles = (detalles) => {
  for (const d of detalles) {
    const sugerida = parseFloat(d.cantidad_sugerida);
    if (!Number.isFinite(sugerida) || sugerida <= 0) {
      return 'Cada detalle debe tener una cantidad sugerida mayor a cero';
    }
    if (d.cantidad_comprada != null) {
      const comprada = parseFloat(d.cantidad_comprada);
      if (!Number.isFinite(comprada) || comprada < 0) {
        return 'La cantidad comprada debe ser mayor o igual a cero';
      }
    }
    if (d.precio_estimado_unitario != null) {
      const precio = parseFloat(d.precio_estimado_unitario);
      if (!Number.isFinite(precio) || precio < 0) {
        return 'El precio estimado unitario debe ser mayor o igual a cero';
      }
    }
  }
  return null;
};

exports.listarListas = async (req, res) => {
  try {
    const { estado } = req.query;
    const where = {};
    if (estado) where.estado_lista = estado;

    const listas = await ListaCompra.findAll({
      where,
      include: [{
        model: DetalleListaCompra,
        include: [{ model: Ingrediente }],
      }],
      order: [['fecha_creacion', 'DESC']],
    });

    res.json({ status: 'success', data: listas });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar compras' });
  }
};

exports.crearLista = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { detalles, observaciones, fecha_creacion } = req.body;

    if (Array.isArray(detalles) && detalles.length > 0) {
      const errMsg = validarDetalles(detalles);
      if (errMsg) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: errMsg });
      }
    }

    const payload = {
      estado_lista: 'Borrador',
      observaciones: observaciones ?? null,
    };
    if (fecha_creacion) {
      const fechaISO = normalizarFechaISO(fecha_creacion);
      if (fechaISO) payload.fecha_creacion = fechaISO;
    }

    const lista = await ListaCompra.create(payload, { transaction });

    if (Array.isArray(detalles) && detalles.length > 0) {
      const detalleData = detalles.map((d) => ({
        id_lista: lista.id_lista,
        id_ingrediente: d.id_ingrediente,
        cantidad_sugerida: parseFloat(d.cantidad_sugerida),
        cantidad_comprada: d.cantidad_comprada != null ? parseFloat(d.cantidad_comprada) : 0,
        precio_estimado_unitario: d.precio_estimado_unitario != null ? parseFloat(d.precio_estimado_unitario) : null,
      }));
      await DetalleListaCompra.bulkCreate(detalleData, { transaction });
    }

    await transaction.commit();

    const listaCompleta = await ListaCompra.findByPk(lista.id_lista, {
      include: [{ model: DetalleListaCompra, include: [{ model: Ingrediente }] }],
    });

    res.status(201).json({ status: 'success', data: listaCompleta });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al crear lista de compras' });
  }
};

exports.actualizarLista = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { estado_lista, observaciones, detalles } = req.body;
    const lista = await ListaCompra.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });

    if (!lista) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
    }

    // Bloquea cualquier modificación de ítems o reversión de estado en listas Completadas (RF-02)
    if (lista.estado_lista === 'Completada') {
      if (detalles) {
        await transaction.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'La lista está Completada: sus ítems ya están registrados como lotes',
        });
      }
      if (estado_lista && estado_lista !== 'Completada') {
        await transaction.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'No se puede revertir el estado de una lista Completada',
        });
      }
    } else if (estado_lista === 'Completada') {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'Para completar la lista y generar los lotes utilice el endpoint /completar',
      });
    }

    if (estado_lista) lista.estado_lista = estado_lista;
    if (observaciones !== undefined) lista.observaciones = observaciones;
    await lista.save({ transaction });

    if (Array.isArray(detalles)) {
      const errMsg = validarDetalles(detalles);
      if (errMsg) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: errMsg });
      }
      await DetalleListaCompra.destroy({ where: { id_lista: lista.id_lista }, transaction });
      await DetalleListaCompra.bulkCreate(
        detalles.map((d) => ({
          id_lista: lista.id_lista,
          id_ingrediente: d.id_ingrediente,
          cantidad_sugerida: parseFloat(d.cantidad_sugerida),
          cantidad_comprada: d.cantidad_comprada != null ? parseFloat(d.cantidad_comprada) : 0,
          precio_estimado_unitario: d.precio_estimado_unitario != null ? parseFloat(d.precio_estimado_unitario) : null,
        })),
        { transaction },
      );
    }

    await transaction.commit();

    const listaCompleta = await ListaCompra.findByPk(lista.id_lista, {
      include: [{ model: DetalleListaCompra, include: [{ model: Ingrediente }] }],
    });
    res.json({ status: 'success', data: listaCompleta });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al actualizar lista' });
  }
};

exports.completarLista = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    // FOR UPDATE en la tabla principal sin OUTER JOIN (compatible con PostgreSQL)
    const lista = await ListaCompra.findByPk(req.params.id, {
      transaction,
      lock: transaction.LOCK?.UPDATE,
    });

    if (!lista) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Lista no encontrada' });
    }

    if (lista.estado_lista === 'Completada') {
      await transaction.rollback();
      return res.status(400).json({
        status: 'error',
        message: 'La lista ya fue completada: los lotes ya fueron generados',
      });
    }

    const hoy = hoyVET();
    const { fecha_venc } = req.body || {};
    let fechaVencISO;
    if (fecha_venc !== undefined && fecha_venc !== null && fecha_venc !== '') {
      fechaVencISO = normalizarFechaISO(fecha_venc);
      if (!fechaVencISO || fechaVencISO < hoy) {
        await transaction.rollback();
        return res.status(400).json({
          status: 'error',
          message: 'La fecha de vencimiento debe ser válida y posterior o igual a hoy',
        });
      }
    } else {
      fechaVencISO = sumarMesesISO(hoy, 6);
    }

    const detallesLista = await DetalleListaCompra.findAll({
      where: { id_lista: lista.id_lista },
      transaction,
    });

    lista.estado_lista = 'Completada';
    await lista.save({ transaction });

    const lotesToCreate = [];
    for (const detalle of detallesLista) {
      // Si cantidad_comprada está definida (incluyendo explícitamente 0), respetarla sin caer a sugerida
      const cantidad = detalle.cantidad_comprada != null
        ? parseFloat(detalle.cantidad_comprada)
        : (parseFloat(detalle.cantidad_sugerida) || 0);

      if (Number.isFinite(cantidad) && cantidad > 0) {
        lotesToCreate.push({
          id_ingrediente: detalle.id_ingrediente,
          cantidad_actual: cantidad,
          cantidad_inicial: cantidad,
          fecha_ingreso: hoy,
          fecha_venc: fechaVencISO,
          precio_compra_unitario: detalle.precio_estimado_unitario,
          moneda: detalle.moneda || 'USD',
        });
      }
    }

    if (lotesToCreate.length > 0) {
      const lotesCreados = await LoteIngrediente.bulkCreate(lotesToCreate, { transaction, validate: true });
      if (MovimientoInventario?.bulkCreate) {
        const origen = Array.isArray(lotesCreados) && lotesCreados.length > 0 ? lotesCreados : lotesToCreate;
        const usuarioId = req.usuario?.id_usuario ?? req.user?.id ?? null;
        await MovimientoInventario.bulkCreate(
          origen.map((l) => ({
            id_ingrediente: l.id_ingrediente,
            id_lote: l.id_lote || null,
            id_pedido: null,
            tipo: 'compra',
            cantidad_delta: parseFloat(l.cantidad_inicial),
            stock_resultante: parseFloat(l.cantidad_actual),
            motivo: `Ingreso por lista de compras #${lista.id_lista}`,
            usuario_id: usuarioId,
          })),
          { transaction }
        );
      }
    }

    await transaction.commit();
    res.json({ status: 'success', data: lista });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al completar lista' });
  }
};
