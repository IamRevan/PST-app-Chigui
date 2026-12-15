const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const MovimientoInventario = sequelize.define('MovimientoInventario', {
  id_movimiento: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  id_ingrediente: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'ingredientes', key: 'id_ingrediente' },
  },
  id_lote: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'lotes_ingredientes', key: 'id_lote' },
  },
  id_pedido: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'pedidos', key: 'id_pedido' },
  },
  tipo: {
    type: DataTypes.STRING(30),
    allowNull: false,
  },
  cantidad_delta: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: false,
  },
  stock_resultante: {
    type: DataTypes.DECIMAL(12, 4),
    allowNull: true,
  },
  motivo: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  usuario_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'usuarios', key: 'id_usuario' },
  },
}, {
  tableName: 'movimientos_inventario',
  underscored: true,
});

module.exports = MovimientoInventario;
