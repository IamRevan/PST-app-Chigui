const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const PagoPedido = sequelize.define('PagoPedido', {
  id_pago: {
    type: DataTypes.INTEGER,
    primaryKey: true,
    autoIncrement: true,
  },
  id_pedido: {
    type: DataTypes.INTEGER,
    allowNull: false,
    references: { model: 'pedidos', key: 'id_pedido' },
  },
  monto_usd: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
  },
  monto_original: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
  },
  moneda: {
    type: DataTypes.STRING(10),
    allowNull: false,
    defaultValue: 'USD',
    validate: {
      isIn: [['USD', 'Bs', 'EUR']],
    },
  },
  tasa_bcv_usada: {
    type: DataTypes.DECIMAL(14, 4),
    allowNull: true,
  },
  metodo_pago: {
    type: DataTypes.STRING(40),
    allowNull: false,
  },
  referencia: {
    type: DataTypes.STRING(100),
    allowNull: true,
  },
  observaciones: {
    type: DataTypes.TEXT,
    allowNull: true,
  },
  usuario_id: {
    type: DataTypes.INTEGER,
    allowNull: true,
    references: { model: 'usuarios', key: 'id_usuario' },
  },
  fecha_pago: {
    type: DataTypes.DATE,
    allowNull: false,
    defaultValue: DataTypes.NOW,
  },
}, {
  tableName: 'pagos_pedido',
  underscored: true,
});

module.exports = PagoPedido;
