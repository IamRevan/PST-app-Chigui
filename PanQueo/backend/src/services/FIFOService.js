const { Op } = require('sequelize');
const {
  LoteIngrediente, Ingrediente, RecetaIngrediente, Pedido, DetallePedido, ConsumoLote, MovimientoInventario,
} = require('../models');
const sequelize = require('../config/database');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const redondear2 = (n) => Math.round(n * 100) / 100;

class FIFOService {
  /**
   * Agrega los requerimientos de ingredientes para una lista de líneas [{ id_receta, cantidad }].
   */
  async agregarRequerimientosDeLineas(lineas, { transaction, strict = false } = {}) {
    if (!Array.isArray(lineas) || lineas.length === 0) {
      return new Map();
    }

    const recetaIds = [...new Set(lineas.map((l) => Number(l.id_receta)))];
    const recetaIngredientes = await RecetaIngrediente.findAll({
      where: { id_receta: { [Op.in]: recetaIds } },
      include: [{ model: Ingrediente }],
      ...(transaction ? { transaction } : {}),
    });

    if (strict && recetaIngredientes.length === 0) {
      throw new Error('Las recetas del pedido no tienen ingredientes registrados');
    }

    // Agregación: el mismo ingrediente puede venir de varias recetas en el pedido
    const requerimientos = new Map(); // id_ingrediente -> { cantidad, nombre, unidad }
    for (const linea of lineas) {
      const idReceta = Number(linea.id_receta);
      const cantidadLinea = parseFloat(linea.cantidad);
      const mult = Number.isFinite(cantidadLinea) && cantidadLinea > 0 ? cantidadLinea : 1;
      const ingredientesReceta = recetaIngredientes.filter((ri) => Number(ri.id_receta) === idReceta);

      if (strict && ingredientesReceta.length === 0) {
        throw new Error(`La receta ID ${idReceta} no tiene ingredientes registrados`);
      }

      for (const ri of ingredientesReceta) {
        const necesita = redondear2(parseFloat(ri.cantidad_requerida) * mult);
        const actual = requerimientos.get(ri.id_ingrediente) || {
          cantidad: 0,
          nombre: ri.Ingrediente?.nombre_ing || `ID ${ri.id_ingrediente}`,
          unidad: ri.Ingrediente?.unidad_medida || '',
        };
        actual.cantidad = redondear2(actual.cantidad + necesita);
        requerimientos.set(ri.id_ingrediente, actual);
      }
    }

    return requerimientos;
  }

  /**
   * Construye el requerimiento agregado de ingredientes de un pedido.
   * Fuente de verdad: pedido_detalles (multi-receta, con cantidad por receta).
   * Fallback legacy: pedido.id_receta único con cantidad 1.
   */
  async construirRequerimientos(idPedido, transaction) {
    const detalles = await DetallePedido.findAll({ where: { id_pedido: idPedido }, transaction });

    let lineas;
    if (detalles.length > 0) {
      lineas = detalles.map((d) => ({
        id_receta: d.id_receta,
        cantidad: parseFloat(d.cantidad) || 1,
      }));
    } else {
      const pedido = await Pedido.findByPk(idPedido, { transaction });
      if (!pedido || !pedido.id_receta) {
        throw new Error('El pedido no tiene recetas asociadas');
      }
      lineas = [{ id_receta: pedido.id_receta, cantidad: 1 }];
    }

    return this.agregarRequerimientosDeLineas(lineas, { transaction, strict: true });
  }

  /**
   * Implementa FEFO (FIFO por vencimiento) para consumir ingredientes de lotes NO vencidos.
   * Bloquea pedido y lotes con FOR UPDATE en PostgreSQL para evitar condiciones de carrera.
   * Idempotente vía estado del pedido + verificación real en `consumos_lote`.
   */
  async consumirIngredientes(idPedido, options = {}) {
    const transaction = options.transaction || await sequelize.transaction();
    const ownTransaction = !options.transaction;

    try {
      const pedido = options.pedido || await Pedido.findByPk(idPedido, {
        transaction,
        lock: transaction.LOCK?.UPDATE,
      });
      if (!pedido) throw new Error('Pedido no encontrado');

      // Idempotencia real: verifica tanto estado como registros existentes en consumos_lote
      const consumosExistentes = await ConsumoLote.count({
        where: { id_pedido: idPedido },
        transaction,
      });
      if (pedido.estado_entrega === 'En Cocina' || consumosExistentes > 0) {
        throw new Error('El pedido ya fue procesado a "En Cocina": el descuento de inventario ya se realizó');
      }
      if (pedido.estado_entrega !== 'Por Preparar') {
        throw new Error(`No se puede descontar inventario de un pedido en estado "${pedido.estado_entrega}"`);
      }

      const requerimientos = await this.construirRequerimientos(idPedido, transaction);
      const ingredientIds = [...requerimientos.keys()];
      const hoy = hoyVET();

      // Solo lotes útiles NO vencidos (fecha_venc >= hoyVET), con bloqueo pesimista
      const todosLosLotes = await LoteIngrediente.findAll({
        where: {
          id_ingrediente: { [Op.in]: ingredientIds },
          cantidad_actual: { [Op.gt]: 0 },
          fecha_venc: { [Op.gte]: hoy },
        },
        order: [['fecha_venc', 'ASC'], ['id_lote', 'ASC']],
        lock: transaction.LOCK?.UPDATE,
        transaction,
      });

      const lotesMap = new Map();
      for (const lote of todosLosLotes) {
        if (!lotesMap.has(lote.id_ingrediente)) {
          lotesMap.set(lote.id_ingrediente, []);
        }
        lotesMap.get(lote.id_ingrediente).push(lote);
      }

      // 1. Validar stock útil suficiente para todos los ingredientes
      for (const [idIngrediente, req] of requerimientos.entries()) {
        const lotes = lotesMap.get(idIngrediente) || [];
        const stockTotal = redondear2(
          lotes.reduce((sum, l) => sum + parseFloat(l.cantidad_actual), 0)
        );

        if (stockTotal < req.cantidad) {
          throw new Error(
            `Stock insuficiente para ${req.nombre}. ` +
            `Requerido: ${req.cantidad}, Disponible: ${stockTotal}`
          );
        }
      }

      // 2. Descontar en memoria redondeando en cada paso para evitar residuos < 0.01
      const lotesModificados = [];
      const consumosParaLog = [];
      const movimientosParaLog = [];
      for (const [idIngrediente, req] of requerimientos.entries()) {
        let cantidadRequerida = redondear2(req.cantidad);
        const lotes = lotesMap.get(idIngrediente) || [];

        for (const lote of lotes) {
          if (cantidadRequerida <= 0) break;

          const disponible = redondear2(parseFloat(lote.cantidad_actual));
          if (disponible <= 0) continue;

          let consumido;
          if (disponible >= cantidadRequerida) {
            lote.cantidad_actual = redondear2(disponible - cantidadRequerida).toFixed(2);
            consumido = cantidadRequerida;
            cantidadRequerida = 0;
          } else {
            lote.cantidad_actual = 0;
            consumido = disponible;
            cantidadRequerida = redondear2(cantidadRequerida - disponible);
          }

          const consumidoRedondeado = redondear2(consumido);
          if (consumidoRedondeado <= 0) continue;

          lotesModificados.push(lote);
          consumosParaLog.push({
            id_pedido: idPedido,
            id_lote: lote.id_lote,
            id_ingrediente: lote.id_ingrediente,
            cantidad_consumida: consumidoRedondeado,
          });
          movimientosParaLog.push({
            id_ingrediente: lote.id_ingrediente,
            id_lote: lote.id_lote,
            id_pedido: idPedido,
            tipo: 'consumo_pedido',
            cantidad_delta: -consumidoRedondeado,
            stock_resultante: parseFloat(lote.cantidad_actual),
            motivo: `Consumo FIFO pedido #${idPedido}`,
            usuario_id: options.usuarioId || null,
          });
        }
      }

      // 3. Guardar lotes modificados secuencialmente en la misma conexión transaccional de Postgres
      for (const lote of lotesModificados) {
        await lote.save({ transaction });
      }
      if (consumosParaLog.length > 0) {
        await ConsumoLote.bulkCreate(consumosParaLog, { transaction });
      }
      if (movimientosParaLog.length > 0 && MovimientoInventario?.bulkCreate) {
        await MovimientoInventario.bulkCreate(movimientosParaLog, { transaction });
      }

      // 4. Actualizar estado del pedido (sin doble UPDATE si el caller guarda la misma instancia)
      pedido.estado_entrega = 'En Cocina';
      if (!options.skipPedidoSave) {
        await pedido.save({ transaction });
      }

      if (ownTransaction) await transaction.commit();
      return { success: true, message: 'Ingredientes consumidos correctamente' };
    } catch (error) {
      if (ownTransaction) await transaction.rollback();
      throw error;
    }
  }

  /**
   * Revierte los consumos FIFO de un pedido al cancelarlo, o registra merma de producción.
   */
  async revertirConsumoPedido(idPedido, { transaction, reintegrar = true, motivo = '', usuarioId = null } = {}) {
    const consumos = await ConsumoLote.findAll({
      where: { id_pedido: idPedido },
      transaction,
    });

    if (consumos.length === 0) {
      return { reintegrado: false, lotes_afectados: 0 };
    }

    const movimientos = [];
    const lotesAfectados = new Set();

    if (reintegrar !== false) {
      for (const consumo of consumos) {
        const cantidad = redondear2(parseFloat(consumo.cantidad_consumida) || 0);
        if (cantidad <= 0) continue;

        const lote = await LoteIngrediente.findByPk(consumo.id_lote, {
          transaction,
          lock: transaction?.LOCK?.UPDATE,
        });
        if (!lote) continue;

        const maxInicial = parseFloat(lote.cantidad_inicial);
        const stockSumado = redondear2((parseFloat(lote.cantidad_actual) || 0) + cantidad);
        const nuevoStock = Number.isFinite(maxInicial) ? Math.min(maxInicial, stockSumado) : stockSumado;
        lote.cantidad_actual = nuevoStock.toFixed(2);
        await lote.save({ transaction });
        lotesAfectados.add(lote.id_lote);

        movimientos.push({
          id_ingrediente: consumo.id_ingrediente,
          id_lote: lote.id_lote,
          id_pedido: idPedido,
          tipo: 'reversa_cancelacion',
          cantidad_delta: cantidad,
          stock_resultante: nuevoStock,
          motivo: motivo || `Cancelacion de pedido #${idPedido} (reintegro FIFO)`,
          usuario_id: usuarioId || null,
        });
      }

      if (movimientos.length > 0 && MovimientoInventario?.bulkCreate) {
        await MovimientoInventario.bulkCreate(movimientos, { transaction });
      }
      return { reintegrado: true, lotes_afectados: lotesAfectados.size };
    }

    for (const consumo of consumos) {
      movimientos.push({
        id_ingrediente: consumo.id_ingrediente,
        id_lote: consumo.id_lote,
        id_pedido: idPedido,
        tipo: 'merma_produccion',
        cantidad_delta: 0,
        stock_resultante: null,
        motivo: motivo || `Cancelacion de pedido #${idPedido} registrada como merma de produccion`,
        usuario_id: usuarioId || null,
      });
    }

    if (movimientos.length > 0 && MovimientoInventario?.bulkCreate) {
      await MovimientoInventario.bulkCreate(movimientos, { transaction });
    }
    return { reintegrado: false, lotes_afectados: 0 };
  }

  /**
   * Verifica stock útil NO vencido acumulando ingredientes compartidos entre múltiples recetas.
   * @param {Array<{ id_receta: number, cantidad?: number }>} items
   */
  async verificarStockMultiReceta(items) {
    const requerimientos = await this.agregarRequerimientosDeLineas(items, { strict: false });

    if (requerimientos.size === 0) {
      return { suficiente: true, detalles: [] };
    }

    const ingredientIds = [...requerimientos.keys()];
    const hoy = hoyVET();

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

    const stockMap = new Map();
    for (const item of stockTotales) {
      stockMap.set(Number(item.id_ingrediente), redondear2(parseFloat(item.total_stock || 0)));
    }

    const detalles = [];
    for (const [idIngrediente, req] of requerimientos.entries()) {
      const stockDisponible = stockMap.get(Number(idIngrediente)) || 0;
      detalles.push({
        id_ingrediente: idIngrediente,
        ingrediente: req.nombre,
        unidad: req.unidad,
        requerido: req.cantidad,
        disponible: stockDisponible,
        suficiente: stockDisponible >= req.cantidad,
      });
    }

    return {
      suficiente: detalles.every((d) => d.suficiente),
      detalles,
    };
  }

  async verificarStockSuficiente(idReceta) {
    const resultado = await this.verificarStockMultiReceta([{ id_receta: idReceta, cantidad: 1 }]);
    return {
      suficiente: resultado.suficiente,
      detalles: resultado.detalles.map(({ ingrediente, requerido, disponible, suficiente }) => ({
        ingrediente,
        requerido,
        disponible,
        suficiente,
      })),
    };
  }
}

module.exports = new FIFOService();
