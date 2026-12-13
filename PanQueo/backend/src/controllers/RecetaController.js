const { Receta, RecetaIngrediente, Ingrediente, DetallePedido, Pedido } = require('../models');
const AsistenteService = require('../services/AsistenteService');
const sequelize = require('../config/database');

const pickRecetaFields = (body) => {
  const out = {};
  for (const k of ['nombre_receta', 'instrucciones', 'rendimiento', 'precio_sugerido']) {
    if (body[k] !== undefined) out[k] = body[k];
  }
  return out;
};

const validarIngredientes = (ingredientes) => {
  const vistos = new Set();
  for (const ing of ingredientes) {
    const idIng = Number(ing?.id_ingrediente);
    const cant = parseFloat(ing?.cantidad_requerida);
    if (!Number.isInteger(idIng) || idIng <= 0) {
      return 'Cada ingrediente debe tener un id_ingrediente válido';
    }
    if (!Number.isFinite(cant) || cant <= 0) {
      return 'La cantidad requerida de cada ingrediente debe ser mayor a cero';
    }
    if (vistos.has(idIng)) {
      return 'No se pueden duplicar ingredientes en la misma receta';
    }
    vistos.add(idIng);
  }
  return null;
};

exports.listar = async (req, res) => {
  try {
    const recetas = await Receta.findAll({
      include: [{
        model: RecetaIngrediente,
        include: [{ model: Ingrediente }],
      }],
      order: [['nombre_receta', 'ASC']],
    });
    res.json({ status: 'success', data: recetas });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al listar recetas' });
  }
};

exports.obtener = async (req, res) => {
  try {
    const receta = await Receta.findByPk(req.params.id, {
      include: [{
        model: RecetaIngrediente,
        include: [{ model: Ingrediente }],
      }],
    });
    if (!receta) {
      return res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
    }
    res.json({ status: 'success', data: receta });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al obtener receta' });
  }
};

exports.crear = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { ingredientes } = req.body;
    const data = pickRecetaFields(req.body);

    if (!data.nombre_receta || !String(data.nombre_receta).trim()) {
      await transaction.rollback();
      return res.status(400).json({ status: 'error', message: 'El nombre de la receta es requerido' });
    }

    if (Array.isArray(ingredientes) && ingredientes.length > 0) {
      const errMsg = validarIngredientes(ingredientes);
      if (errMsg) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: errMsg });
      }
    }

    const receta = await Receta.create(data, { transaction });

    if (Array.isArray(ingredientes) && ingredientes.length > 0) {
      const recetaIngs = ingredientes.map((ing) => ({
        id_receta: receta.id_receta,
        id_ingrediente: ing.id_ingrediente,
        cantidad_requerida: parseFloat(ing.cantidad_requerida),
      }));
      await RecetaIngrediente.bulkCreate(recetaIngs, { transaction });
    }

    await transaction.commit();

    const recetaCompleta = await Receta.findByPk(receta.id_receta, {
      include: [{ model: RecetaIngrediente, include: [{ model: Ingrediente }] }],
    });

    res.status(201).json({ status: 'success', data: recetaCompleta });
  } catch (error) {
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al crear receta' });
  }
};

exports.simularCosto = async (req, res) => {
  try {
    const receta = await Receta.findByPk(req.params.id);
    if (!receta) {
      return res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
    }
    const resultado = await AsistenteService.sugerirPrecios(req.params.id);
    res.json({ status: 'success', data: resultado });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al simular costos' });
  }
};

exports.actualizar = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const { ingredientes } = req.body;
    const data = pickRecetaFields(req.body);
    const receta = await Receta.findByPk(req.params.id, { transaction });

    if (!receta) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Receta no encontrada' });
    }

    if (Array.isArray(ingredientes) && ingredientes.length > 0) {
      const errMsg = validarIngredientes(ingredientes);
      if (errMsg) {
        await transaction.rollback();
        return res.status(400).json({ status: 'error', message: errMsg });
      }
    }

    await receta.update(data, { transaction });

    if (Array.isArray(ingredientes)) {
      await RecetaIngrediente.destroy({ where: { id_receta: receta.id_receta }, transaction });
      if (ingredientes.length > 0) {
        const recetaIngs = ingredientes.map((ing) => ({
          id_receta: receta.id_receta,
          id_ingrediente: ing.id_ingrediente,
          cantidad_requerida: parseFloat(ing.cantidad_requerida),
        }));
        await RecetaIngrediente.bulkCreate(recetaIngs, { transaction });
      }
    }

    await transaction.commit();

    const recetaCompleta = await Receta.findByPk(receta.id_receta, {
      include: [{ model: RecetaIngrediente, include: [{ model: Ingrediente }] }],
    });

    res.json({ status: 'success', data: recetaCompleta });
  } catch (error) {
    console.error('Error actualizar receta:', error);
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al actualizar receta' });
  }
};

exports.verificarStock = async (req, res) => {
  try {
    const FIFOService = require('../services/FIFOService');
    const resultado = await FIFOService.verificarStockSuficiente(req.params.id);
    res.json({ status: 'success', data: resultado });
  } catch (error) {
    res.status(500).json({ status: 'error', message: 'Error al verificar stock' });
  }
};

// DELETE /recetas/:id — elimina un producto si no está asociado a pedidos (multi-receta o legacy).
exports.eliminar = async (req, res) => {
  const transaction = await sequelize.transaction();
  try {
    const receta = await Receta.findByPk(req.params.id, { transaction });
    if (!receta) {
      await transaction.rollback();
      return res.status(404).json({ status: 'error', message: 'Producto no encontrado' });
    }

    const [usadaEnDetalles, usadaEnPedidosLegacy] = await Promise.all([
      DetallePedido.count({ where: { id_receta: receta.id_receta }, transaction }),
      Pedido.count({ where: { id_receta: receta.id_receta }, transaction }),
    ]);

    if (usadaEnDetalles > 0 || usadaEnPedidosLegacy > 0) {
      await transaction.rollback();
      return res.status(409).json({
        status: 'error',
        message: 'No se puede eliminar: este producto está asociado a pedidos.',
      });
    }

    await RecetaIngrediente.destroy({ where: { id_receta: receta.id_receta }, transaction });
    await receta.destroy({ transaction });

    await transaction.commit();
    res.json({ status: 'success', message: 'Producto eliminado' });
  } catch (error) {
    console.error('Error eliminar receta:', error);
    await transaction.rollback();
    res.status(500).json({ status: 'error', message: 'Error al eliminar el producto' });
  }
};
