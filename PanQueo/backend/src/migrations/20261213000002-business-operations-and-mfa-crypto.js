'use strict';

/**
 * Fase de Valor Operativo + Cifrado MFA (idempotente, 100% PostgreSQL):
 * 1. Agrega 'Cancelado' al enum de `pedidos.estado_entrega`.
 * 2. Amplia `usuarios.mfa_secret` y `usuarios.mfa_pending_secret` a VARCHAR(255) para AES-256-GCM.
 * 3. Crea tabla `pagos_pedido` (multi-abono multimoneda con tasa BCV y referencia).
 * 4. Crea tabla `movimientos_inventario` (bitacora persistente de ajustes, compras, consumos y reversas).
 */
module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(
      `ALTER TYPE "enum_pedidos_estado_entrega" ADD VALUE IF NOT EXISTS 'Cancelado';`
    );

    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "mfa_secret" TYPE VARCHAR(255);`
    );
    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "mfa_pending_secret" TYPE VARCHAR(255);`
    );

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "pagos_pedido" (
        "id_pago" SERIAL PRIMARY KEY,
        "id_pedido" INTEGER NOT NULL REFERENCES "pedidos"("id_pedido") ON DELETE CASCADE ON UPDATE CASCADE,
        "monto_usd" DECIMAL(12, 2) NOT NULL,
        "monto_original" DECIMAL(12, 2) NOT NULL,
        "moneda" VARCHAR(10) NOT NULL DEFAULT 'USD' CHECK ("moneda" IN ('USD', 'Bs', 'EUR')),
        "tasa_bcv_usada" DECIMAL(14, 4) NULL,
        "metodo_pago" VARCHAR(40) NOT NULL,
        "referencia" VARCHAR(100) NULL,
        "observaciones" TEXT NULL,
        "usuario_id" INTEGER NULL REFERENCES "usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE CASCADE,
        "fecha_pago" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(
      `CREATE INDEX IF NOT EXISTS "idx_pagos_pedido_id_pedido" ON "pagos_pedido" ("id_pedido");`
    );
    await queryInterface.sequelize.query(
      `CREATE INDEX IF NOT EXISTS "idx_pagos_pedido_fecha_pago" ON "pagos_pedido" ("fecha_pago");`
    );

    await queryInterface.sequelize.query(`
      CREATE TABLE IF NOT EXISTS "movimientos_inventario" (
        "id_movimiento" SERIAL PRIMARY KEY,
        "id_ingrediente" INTEGER NOT NULL REFERENCES "ingredientes"("id_ingrediente") ON DELETE CASCADE ON UPDATE CASCADE,
        "id_lote" INTEGER NULL REFERENCES "lotes_ingredientes"("id_lote") ON DELETE SET NULL ON UPDATE CASCADE,
        "id_pedido" INTEGER NULL REFERENCES "pedidos"("id_pedido") ON DELETE SET NULL ON UPDATE CASCADE,
        "tipo" VARCHAR(30) NOT NULL,
        "cantidad_delta" DECIMAL(12, 4) NOT NULL,
        "stock_resultante" DECIMAL(12, 4) NULL,
        "motivo" TEXT NULL,
        "usuario_id" INTEGER NULL REFERENCES "usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE CASCADE,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT NOW()
      );
    `);
    await queryInterface.sequelize.query(
      `CREATE INDEX IF NOT EXISTS "idx_movimientos_inv_ingrediente" ON "movimientos_inventario" ("id_ingrediente");`
    );
    await queryInterface.sequelize.query(
      `CREATE INDEX IF NOT EXISTS "idx_movimientos_inv_created_at" ON "movimientos_inventario" ("created_at");`
    );
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "movimientos_inventario";`);
    await queryInterface.sequelize.query(`DROP TABLE IF EXISTS "pagos_pedido";`);
    // Nota: ALTER TYPE DROP VALUE no se soporta de forma segura en PostgreSQL.
  },
};
