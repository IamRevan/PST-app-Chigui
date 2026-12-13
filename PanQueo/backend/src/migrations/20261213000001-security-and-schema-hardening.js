'use strict';

/**
 * Endurecimiento de esquema PostgreSQL (idempotente):
 * 1. `usuarios.rol` pasa a DEFAULT 'vendedor' (antes conservaba DEFAULT 'admin' de la migración inicial).
 * 2. `historial_tasa_cambio.valor_bs_por_usd` pasa a DECIMAL(14, 4) para igualar la precisión de EUR.
 * 3. `usuarios.pending_email` permite confirmar el cambio de correo antes de sobrescribir `email`.
 */
module.exports = {
  up: async (queryInterface) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "rol" SET DEFAULT 'vendedor';`
    );
    await queryInterface.sequelize.query(
      `ALTER TABLE "historial_tasa_cambio" ALTER COLUMN "valor_bs_por_usd" TYPE DECIMAL(14, 4);`
    );
    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" ADD COLUMN IF NOT EXISTS "pending_email" VARCHAR(255) NULL;`
    );
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" DROP COLUMN IF EXISTS "pending_email";`
    );
    await queryInterface.sequelize.query(
      `ALTER TABLE "usuarios" ALTER COLUMN "rol" SET DEFAULT 'admin';`
    );
    await queryInterface.sequelize.query(
      `ALTER TABLE "historial_tasa_cambio" ALTER COLUMN "valor_bs_por_usd" TYPE DECIMAL(10, 4);`
    );
  },
};
