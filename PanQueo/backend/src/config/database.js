const { Sequelize } = require('sequelize');
require('dotenv').config();

const esProduccion = process.env.NODE_ENV === 'production';
const esTest = process.env.NODE_ENV === 'test';
const dbName = esTest
  ? (process.env.DB_TEST_NAME || 'panqueo_test')
  : (process.env.DB_NAME || 'panqueo');

const sequelize = new Sequelize(
  dbName,
  process.env.DB_USER || 'postgres',
  process.env.DB_PASSWORD,
  {
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    dialect: 'postgres',
    logging: false,
    define: {
      timestamps: true,
      underscored: true,
    },
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
    ...(esProduccion ? {
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
        },
      },
    } : {}),
  }
);

module.exports = sequelize;
