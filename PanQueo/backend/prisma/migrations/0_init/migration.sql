-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "enum_lista_compras_estado" AS ENUM ('Borrador', 'En Progreso', 'Completada');

-- CreateEnum
CREATE TYPE "enum_lista_compras_estado_lista" AS ENUM ('Borrador', 'En Progreso', 'Completada');

-- CreateEnum
CREATE TYPE "enum_lotes_ingredientes_moneda" AS ENUM ('Bs', 'USD');

-- CreateEnum
CREATE TYPE "enum_lotes_moneda" AS ENUM ('Bs', 'USD');

-- CreateEnum
CREATE TYPE "enum_pedidos_estado_entrega" AS ENUM ('Por Preparar', 'En Cocina', 'Listo', 'Entregado', 'Cancelado');

-- CreateEnum
CREATE TYPE "enum_pedidos_estado_pago" AS ENUM ('Pendiente', 'Abonado', 'Pagado');

-- CreateEnum
CREATE TYPE "enum_usuarios_rol" AS ENUM ('admin', 'cocinero', 'vendedor', 'desarrollador');

-- CreateTable
CREATE TABLE "SequelizeMeta" (
    "name" VARCHAR(255) NOT NULL,

    CONSTRAINT "SequelizeMeta_pkey" PRIMARY KEY ("name")
);

-- CreateTable
CREATE TABLE "auth_eventos" (
    "id_evento" BIGSERIAL NOT NULL,
    "id_usuario" INTEGER,
    "email" VARCHAR(255),
    "tipo" VARCHAR(48) NOT NULL,
    "exito" BOOLEAN NOT NULL DEFAULT true,
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(255),
    "detalle" JSON,
    "created_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "auth_eventos_pkey" PRIMARY KEY ("id_evento")
);

-- CreateTable
CREATE TABLE "clientes" (
    "id_cliente" SERIAL NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "apellido" VARCHAR(255) NOT NULL,
    "cedula" VARCHAR(255) NOT NULL,
    "telefono" VARCHAR(255) NOT NULL,
    "direccion" TEXT,
    "puntos_fidelidad" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "clientes_pkey" PRIMARY KEY ("id_cliente")
);

-- CreateTable
CREATE TABLE "consumos_lote" (
    "id_consumo" SERIAL NOT NULL,
    "id_pedido" INTEGER,
    "id_lote" INTEGER NOT NULL,
    "id_ingrediente" INTEGER NOT NULL,
    "cantidad_consumida" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "consumos_lote_pkey" PRIMARY KEY ("id_consumo")
);

-- CreateTable
CREATE TABLE "detalle_lista_compras" (
    "id_detalle_lista" SERIAL NOT NULL,
    "id_lista" INTEGER NOT NULL,
    "id_ingrediente" INTEGER NOT NULL,
    "cantidad_sugerida" DECIMAL(10,2) NOT NULL,
    "cantidad_comprada" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "precio_estimado_unitario" DECIMAL(10,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "detalle_lista_compras_pkey" PRIMARY KEY ("id_detalle_lista")
);

-- CreateTable
CREATE TABLE "historial_tasa_cambio" (
    "id_tasa" SERIAL NOT NULL,
    "fecha_registro" DATE NOT NULL,
    "valor_bs_por_usd" DECIMAL(14,4) NOT NULL,
    "fuente_referencia" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "valor_bs_por_eur" DECIMAL(14,4),
    "fecha_valor" DATE,
    "sincronizado_en" TIMESTAMPTZ(6),

    CONSTRAINT "historial_tasa_cambio_pkey" PRIMARY KEY ("id_tasa")
);

-- CreateTable
CREATE TABLE "ingredientes" (
    "id_ingrediente" SERIAL NOT NULL,
    "nombre_ing" VARCHAR(255) NOT NULL,
    "stock_minimo" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "unidad_medida" VARCHAR(255) NOT NULL,
    "id_proveedor" INTEGER,
    "categoria" VARCHAR(255),
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "ingredientes_pkey" PRIMARY KEY ("id_ingrediente")
);

-- CreateTable
CREATE TABLE "lista_compras" (
    "id_lista" SERIAL NOT NULL,
    "fecha_creacion" DATE NOT NULL,
    "estado_lista" "enum_lista_compras_estado" NOT NULL DEFAULT 'Borrador',
    "observaciones" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lista_compras_pkey" PRIMARY KEY ("id_lista")
);

-- CreateTable
CREATE TABLE "lotes_ingredientes" (
    "id_lote" SERIAL NOT NULL,
    "id_ingrediente" INTEGER NOT NULL,
    "cantidad_actual" DECIMAL(10,2) NOT NULL,
    "cantidad_inicial" DECIMAL(10,2) NOT NULL,
    "fecha_ingreso" DATE NOT NULL,
    "fecha_venc" DATE NOT NULL,
    "precio_compra_unitario" DECIMAL(10,2),
    "moneda" "enum_lotes_moneda" NOT NULL DEFAULT 'Bs',
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lotes_ingredientes_pkey" PRIMARY KEY ("id_lote")
);

-- CreateTable
CREATE TABLE "movimientos_inventario" (
    "id_movimiento" SERIAL NOT NULL,
    "id_ingrediente" INTEGER NOT NULL,
    "id_lote" INTEGER,
    "id_pedido" INTEGER,
    "tipo" VARCHAR(30) NOT NULL,
    "cantidad_delta" DECIMAL(12,4) NOT NULL,
    "stock_resultante" DECIMAL(12,4),
    "motivo" TEXT,
    "usuario_id" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "movimientos_inventario_pkey" PRIMARY KEY ("id_movimiento")
);

-- CreateTable
CREATE TABLE "pagos_pedido" (
    "id_pago" SERIAL NOT NULL,
    "id_pedido" INTEGER NOT NULL,
    "monto_usd" DECIMAL(12,2) NOT NULL,
    "monto_original" DECIMAL(12,2) NOT NULL,
    "moneda" VARCHAR(10) NOT NULL DEFAULT 'USD',
    "tasa_bcv_usada" DECIMAL(14,4),
    "metodo_pago" VARCHAR(40) NOT NULL,
    "referencia" VARCHAR(100),
    "observaciones" TEXT,
    "usuario_id" INTEGER,
    "fecha_pago" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pagos_pedido_pkey" PRIMARY KEY ("id_pago")
);

-- CreateTable
CREATE TABLE "pedido_detalles" (
    "id_detalle" SERIAL NOT NULL,
    "id_pedido" INTEGER NOT NULL,
    "id_receta" INTEGER NOT NULL,
    "cantidad" DECIMAL(10,2) NOT NULL DEFAULT 1,
    "precio_unitario" DECIMAL(10,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pedido_detalles_pkey" PRIMARY KEY ("id_detalle")
);

-- CreateTable
CREATE TABLE "pedidos" (
    "id_pedido" SERIAL NOT NULL,
    "id_cliente" INTEGER NOT NULL,
    "id_receta" INTEGER,
    "fecha_pedido" DATE NOT NULL,
    "fecha_entrega" DATE NOT NULL,
    "costo_total" DECIMAL(10,2) NOT NULL,
    "monto_abonado" DECIMAL(10,2) NOT NULL DEFAULT 0,
    "estado_pago" "enum_pedidos_estado_pago" NOT NULL DEFAULT 'Pendiente',
    "estado_entrega" "enum_pedidos_estado_entrega" NOT NULL DEFAULT 'Por Preparar',
    "es_delivery" BOOLEAN NOT NULL DEFAULT false,
    "direccion_delivery" TEXT,
    "observaciones" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "pedidos_pkey" PRIMARY KEY ("id_pedido")
);

-- CreateTable
CREATE TABLE "proveedores" (
    "id_proveedor" SERIAL NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "contacto" VARCHAR(255),
    "telefono" VARCHAR(255),
    "direccion" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "proveedores_pkey" PRIMARY KEY ("id_proveedor")
);

-- CreateTable
CREATE TABLE "receta_ingredientes" (
    "id_receta_ing" SERIAL NOT NULL,
    "id_receta" INTEGER NOT NULL,
    "id_ingrediente" INTEGER NOT NULL,
    "cantidad_requerida" DECIMAL(10,2) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "receta_ingredientes_pkey" PRIMARY KEY ("id_receta_ing")
);

-- CreateTable
CREATE TABLE "recetas" (
    "id_receta" SERIAL NOT NULL,
    "nombre_receta" VARCHAR(255) NOT NULL,
    "instrucciones" TEXT,
    "rendimiento" VARCHAR(255),
    "precio_sugerido" DECIMAL(10,2),
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "recetas_pkey" PRIMARY KEY ("id_receta")
);

-- CreateTable
CREATE TABLE "sesiones" (
    "id_sesion" UUID NOT NULL,
    "id_usuario" INTEGER NOT NULL,
    "csrf_hash" VARCHAR(64) NOT NULL,
    "creada_at" TIMESTAMPTZ(6) NOT NULL,
    "expira_at" TIMESTAMPTZ(6) NOT NULL,
    "ultima_actividad_at" TIMESTAMPTZ(6),
    "revocada_at" TIMESTAMPTZ(6),
    "motivo_revocacion" VARCHAR(80),
    "ip" VARCHAR(64),
    "user_agent" VARCHAR(255),

    CONSTRAINT "sesiones_pkey" PRIMARY KEY ("id_sesion")
);

-- CreateTable
CREATE TABLE "tokens_auth" (
    "id_token" SERIAL NOT NULL,
    "id_usuario" INTEGER NOT NULL,
    "tipo" VARCHAR(32) NOT NULL,
    "token_hash" VARCHAR(64) NOT NULL,
    "expira_at" TIMESTAMPTZ(6) NOT NULL,
    "usado_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "tokens_auth_pkey" PRIMARY KEY ("id_token")
);

-- CreateTable
CREATE TABLE "usuarios" (
    "id_usuario" SERIAL NOT NULL,
    "nombre" VARCHAR(255) NOT NULL,
    "apellido" VARCHAR(255) NOT NULL,
    "email" VARCHAR(255) NOT NULL,
    "telefono" VARCHAR(255) NOT NULL,
    "password" VARCHAR(255) NOT NULL,
    "rol" "enum_usuarios_rol" NOT NULL DEFAULT 'vendedor',
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "email_verificado_at" TIMESTAMPTZ(6),
    "password_changed_at" TIMESTAMPTZ(6),
    "failed_login_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_until" TIMESTAMPTZ(6),
    "mfa_enabled" BOOLEAN NOT NULL DEFAULT false,
    "mfa_secret" VARCHAR(255),
    "mfa_pending_secret" VARCHAR(255),
    "mfa_recovery_codes" JSON,
    "mfa_last_step" INTEGER,
    "pending_email" VARCHAR(255),

    CONSTRAINT "usuarios_pkey" PRIMARY KEY ("id_usuario")
);

-- CreateIndex
CREATE INDEX "idx_auth_eventos_usuario_fecha" ON "auth_eventos"("id_usuario", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "clientes_cedula_key" ON "clientes"("cedula");

-- CreateIndex
CREATE INDEX "idx_clientes_telefono" ON "clientes"("telefono");

-- CreateIndex
CREATE INDEX "idx_consumos_created_at" ON "consumos_lote"("created_at");

-- CreateIndex
CREATE INDEX "idx_consumos_ingrediente" ON "consumos_lote"("id_ingrediente");

-- CreateIndex
CREATE INDEX "idx_consumos_lote" ON "consumos_lote"("id_lote");

-- CreateIndex
CREATE INDEX "idx_consumos_pedido" ON "consumos_lote"("id_pedido");

-- CreateIndex
CREATE INDEX "idx_detalle_ingrediente" ON "detalle_lista_compras"("id_ingrediente");

-- CreateIndex
CREATE INDEX "idx_detalle_lista" ON "detalle_lista_compras"("id_lista");

-- CreateIndex
CREATE INDEX "idx_tasa_fecha" ON "historial_tasa_cambio"("fecha_registro");

-- CreateIndex
CREATE UNIQUE INDEX "ingredientes_nombre_ing_key" ON "ingredientes"("nombre_ing");

-- CreateIndex
CREATE INDEX "idx_ingredientes_categoria" ON "ingredientes"("categoria");

-- CreateIndex
CREATE INDEX "idx_ingredientes_proveedor" ON "ingredientes"("id_proveedor");

-- CreateIndex
CREATE INDEX "idx_lista_compras_estado" ON "lista_compras"("estado_lista");

-- CreateIndex
CREATE INDEX "idx_lotes_fecha_venc" ON "lotes_ingredientes"("fecha_venc");

-- CreateIndex
CREATE INDEX "idx_lotes_fifo" ON "lotes_ingredientes"("id_ingrediente", "fecha_venc");

-- CreateIndex
CREATE INDEX "idx_movimientos_inv_created_at" ON "movimientos_inventario"("created_at");

-- CreateIndex
CREATE INDEX "idx_movimientos_inv_ingrediente" ON "movimientos_inventario"("id_ingrediente");

-- CreateIndex
CREATE INDEX "idx_pagos_pedido_fecha_pago" ON "pagos_pedido"("fecha_pago");

-- CreateIndex
CREATE INDEX "idx_pagos_pedido_id_pedido" ON "pagos_pedido"("id_pedido");

-- CreateIndex
CREATE INDEX "idx_pedido_detalles_pedido" ON "pedido_detalles"("id_pedido");

-- CreateIndex
CREATE INDEX "idx_pedido_detalles_receta" ON "pedido_detalles"("id_receta");

-- CreateIndex
CREATE INDEX "idx_pedidos_cliente" ON "pedidos"("id_cliente");

-- CreateIndex
CREATE INDEX "idx_pedidos_estado_entrega" ON "pedidos"("estado_entrega");

-- CreateIndex
CREATE INDEX "idx_pedidos_estado_pago" ON "pedidos"("estado_pago");

-- CreateIndex
CREATE INDEX "idx_pedidos_fecha" ON "pedidos"("fecha_pedido");

-- CreateIndex
CREATE INDEX "idx_pedidos_fecha_entrega" ON "pedidos"("fecha_entrega");

-- CreateIndex
CREATE INDEX "idx_pedidos_receta" ON "pedidos"("id_receta");

-- CreateIndex
CREATE INDEX "idx_proveedores_nombre" ON "proveedores"("nombre");

-- CreateIndex
CREATE INDEX "idx_receta_ing_ingrediente" ON "receta_ingredientes"("id_ingrediente");

-- CreateIndex
CREATE INDEX "idx_receta_ing_receta" ON "receta_ingredientes"("id_receta");

-- CreateIndex
CREATE UNIQUE INDEX "idx_receta_ing_compuesto" ON "receta_ingredientes"("id_receta", "id_ingrediente");

-- CreateIndex
CREATE UNIQUE INDEX "recetas_nombre_receta_key" ON "recetas"("nombre_receta");

-- CreateIndex
CREATE INDEX "idx_sesiones_expira" ON "sesiones"("expira_at");

-- CreateIndex
CREATE INDEX "idx_sesiones_usuario_activa" ON "sesiones"("id_usuario", "revocada_at");

-- CreateIndex
CREATE UNIQUE INDEX "tokens_auth_token_hash_key" ON "tokens_auth"("token_hash");

-- CreateIndex
CREATE INDEX "idx_tokens_auth_usuario_tipo" ON "tokens_auth"("id_usuario", "tipo");

-- CreateIndex
CREATE UNIQUE INDEX "usuarios_email_key" ON "usuarios"("email");

-- AddForeignKey
ALTER TABLE "auth_eventos" ADD CONSTRAINT "auth_eventos_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "consumos_lote" ADD CONSTRAINT "consumos_lote_id_ingrediente_fkey" FOREIGN KEY ("id_ingrediente") REFERENCES "ingredientes"("id_ingrediente") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumos_lote" ADD CONSTRAINT "consumos_lote_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes_ingredientes"("id_lote") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "consumos_lote" ADD CONSTRAINT "consumos_lote_id_pedido_fkey" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id_pedido") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_lista_compras" ADD CONSTRAINT "detalle_lista_compras_id_ingrediente_fkey" FOREIGN KEY ("id_ingrediente") REFERENCES "ingredientes"("id_ingrediente") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "detalle_lista_compras" ADD CONSTRAINT "detalle_lista_compras_id_lista_fkey" FOREIGN KEY ("id_lista") REFERENCES "lista_compras"("id_lista") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ingredientes" ADD CONSTRAINT "ingredientes_id_proveedor_fkey" FOREIGN KEY ("id_proveedor") REFERENCES "proveedores"("id_proveedor") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lotes_ingredientes" ADD CONSTRAINT "lotes_ingredientes_id_ingrediente_fkey" FOREIGN KEY ("id_ingrediente") REFERENCES "ingredientes"("id_ingrediente") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_ingrediente_fkey" FOREIGN KEY ("id_ingrediente") REFERENCES "ingredientes"("id_ingrediente") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_lote_fkey" FOREIGN KEY ("id_lote") REFERENCES "lotes_ingredientes"("id_lote") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_id_pedido_fkey" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id_pedido") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "movimientos_inventario" ADD CONSTRAINT "movimientos_inventario_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_pedido" ADD CONSTRAINT "pagos_pedido_id_pedido_fkey" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id_pedido") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pagos_pedido" ADD CONSTRAINT "pagos_pedido_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "usuarios"("id_usuario") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_id_pedido_fkey" FOREIGN KEY ("id_pedido") REFERENCES "pedidos"("id_pedido") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedido_detalles" ADD CONSTRAINT "pedido_detalles_id_receta_fkey" FOREIGN KEY ("id_receta") REFERENCES "recetas"("id_receta") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_id_cliente_fkey" FOREIGN KEY ("id_cliente") REFERENCES "clientes"("id_cliente") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pedidos" ADD CONSTRAINT "pedidos_id_receta_fkey" FOREIGN KEY ("id_receta") REFERENCES "recetas"("id_receta") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta_ingredientes" ADD CONSTRAINT "receta_ingredientes_id_ingrediente_fkey" FOREIGN KEY ("id_ingrediente") REFERENCES "ingredientes"("id_ingrediente") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "receta_ingredientes" ADD CONSTRAINT "receta_ingredientes_id_receta_fkey" FOREIGN KEY ("id_receta") REFERENCES "recetas"("id_receta") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sesiones" ADD CONSTRAINT "sesiones_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION;

-- AddForeignKey
ALTER TABLE "tokens_auth" ADD CONSTRAINT "tokens_auth_id_usuario_fkey" FOREIGN KEY ("id_usuario") REFERENCES "usuarios"("id_usuario") ON DELETE CASCADE ON UPDATE NO ACTION;

