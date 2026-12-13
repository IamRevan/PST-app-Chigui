require('dotenv').config();

module.exports = {
  development: {
    username: process.env.DB_ADMIN_USER || process.env.DB_USER || 'postgres',
    password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'panqueo',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    dialect: 'postgres',
    define: {
      timestamps: true,
      underscored: true,
    },
    logging: false,
  },
  test: {
    username: process.env.DB_ADMIN_USER || process.env.DB_USER || 'postgres',
    password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.DB_TEST_NAME || 'panqueo_test',
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    dialect: 'postgres',
    define: {
      timestamps: true,
      underscored: true,
    },
    logging: false,
  },
  production: {
    username: process.env.DB_ADMIN_USER || process.env.DB_USER,
    password: process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    host: process.env.DB_HOST,
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    dialect: 'postgres',
    define: {
      timestamps: true,
      underscored: true,
    },
    logging: false,
    pool: {
      max: 10,
      min: 2,
      acquire: 30000,
      idle: 10000,
    },
    dialectOptions: {
      ssl: {
        require: true,
        rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
      },
    },
  },
};
