const { Op } = require('sequelize');
const { Cliente, Pedido, DetallePedido, Receta } = require('../models');
const asyncHandler = require('../middleware/asyncHandler');

const pickClienteFields = (body) => {
  const out = {};
  for (const k of ['nombre', 'apellido', 'cedula', 'telefono', 'direccion']) {
    if (body[k] !== undefined) out[k] = body[k];
  }
  return out;
};

exports.listar = asyncHandler(async (req, res) => {
  const { search, page = 1, limit = 20 } = req.query;
  const where = {};

  if (search) {
    where[Op.or] = [
      { nombre: { [Op.iLike]: `%${search}%` } },
      { apellido: { [Op.iLike]: `%${search}%` } },
      { cedula: { [Op.iLike]: `%${search}%` } },
      { telefono: { [Op.iLike]: `%${search}%` } },
    ];
  }

  const pageNum = Math.max(1, parseInt(page, 10) || 1);
  const limitNum = Math.min(200, Math.max(1, parseInt(limit, 10) || 20));

  const clientes = await Cliente.findAndCountAll({
    where,
    limit: limitNum,
    offset: (pageNum - 1) * limitNum,
    order: [['nombre', 'ASC']],
  });

  res.json({
    status: 'success',
    data: {
      clientes: clientes.rows,
      total: clientes.count,
      pagina: pageNum,
      totalPaginas: Math.ceil(clientes.count / limitNum),
    },
  });
}, 'Error al listar clientes');

exports.obtener = asyncHandler(async (req, res) => {
  const cliente = await Cliente.findByPk(req.params.id);
  if (!cliente) {
    return res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
  }
  res.json({ status: 'success', data: cliente });
}, 'Error al obtener cliente');

exports.crear = asyncHandler(async (req, res) => {
  const { nombre, apellido, cedula, telefono, direccion } = req.body;

  const existe = await Cliente.findOne({ where: { cedula } });
  if (existe) {
    return res.status(400).json({ status: 'error', message: 'La cédula ya está registrada' });
  }

  const cliente = await Cliente.create({ nombre, apellido, cedula, telefono, direccion });
  res.status(201).json({ status: 'success', data: cliente });
}, 'Error al crear cliente');

exports.actualizar = asyncHandler(async (req, res) => {
  const cliente = await Cliente.findByPk(req.params.id);
  if (!cliente) {
    return res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
  }
  await cliente.update(pickClienteFields(req.body));
  res.json({ status: 'success', data: cliente });
}, 'Error al actualizar cliente');

exports.eliminar = asyncHandler(async (req, res) => {
  const cliente = await Cliente.findByPk(req.params.id);
  if (!cliente) {
    return res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
  }

  const pedidosCount = await Pedido.count({ where: { id_cliente: req.params.id } });
  if (pedidosCount > 0) {
    return res.status(409).json({
      status: 'error',
      message: 'No se puede eliminar: el cliente tiene pedidos asociados.',
    });
  }

  await cliente.destroy();
  res.json({ status: 'success', message: 'Cliente eliminado' });
}, 'Error al eliminar cliente');

exports.historial = asyncHandler(async (req, res) => {
  const cliente = await Cliente.findByPk(req.params.id);
  if (!cliente) {
    return res.status(404).json({ status: 'error', message: 'Cliente no encontrado' });
  }

  const pedidos = await Pedido.findAll({
    where: { id_cliente: req.params.id },
    include: [
      {
        model: DetallePedido,
        include: [{ model: Receta, as: 'Receta', attributes: ['id_receta', 'nombre_receta'] }],
      },
      { model: Receta, attributes: ['id_receta', 'nombre_receta'] },
    ],
    order: [['fecha_pedido', 'DESC'], ['id_pedido', 'DESC']],
  });
  res.json({ status: 'success', data: pedidos });
}, 'Error al obtener historial');
