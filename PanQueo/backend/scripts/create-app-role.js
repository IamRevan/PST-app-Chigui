#!/usr/bin/env node
/**
 * scripts/create-app-role.js
 *
 * Crea o actualiza de forma idempotente el rol de PostgreSQL con privilegios
 * mínimos para la API en ejecución (sin DDL en runtime).
 *
 * Uso:
 *   npm run db:create-app-role
 *   npm run db:create-app-role -- panqueo_app
 *
 * Variables de entorno (.env):
 *   DB_HOST, DB_PORT, DB_NAME
 *   DB_ADMIN_USER / DB_ADMIN_PASSWORD (fallback a DB_USER / DB_PASSWORD)
 *   DB_APP_PASSWORD (opcional; si DB_USER coincide con el rol se usa DB_PASSWORD;
 *                    si el rol es nuevo y no se indica contraseña se genera una aleatoria)
 */

const path = require('path');
const crypto = require('crypto');
const { Client } = require('pg');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const IDENT_RE = /^[a-z_][a-z0-9_]{0,62}$/;

function resolveAppPassword(roleName) {
  if (process.env.DB_APP_PASSWORD) {
    return { password: process.env.DB_APP_PASSWORD, explicit: true };
  }
  if (process.env.DB_USER === roleName && process.env.DB_PASSWORD) {
    return { password: process.env.DB_PASSWORD, explicit: true };
  }
  return {
    password: crypto.randomBytes(24).toString('base64url'),
    explicit: false,
  };
}

async function main() {
  const roleName = (process.argv[2] || process.env.DB_APP_USER || 'panqueo_app').trim();
  if (!IDENT_RE.test(roleName)) {
    console.error(`Error: nombre de rol inválido "${roleName}". Usa solo minúsculas, dígitos y guion bajo.`);
    process.exit(1);
  }

  const dbName = (process.env.DB_NAME || 'panqueo').trim();
  if (!IDENT_RE.test(dbName)) {
    console.error(`Error: nombre de base de datos inválido "${dbName}".`);
    process.exit(1);
  }

  const adminUser = (process.env.DB_ADMIN_USER || process.env.DB_USER || 'postgres').trim();
  const adminPassword = process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || '';

  if (roleName === adminUser) {
    console.error(`Error: el rol de aplicación "${roleName}" no debe coincidir con el usuario administrador "${adminUser}".`);
    process.exit(1);
  }

  const client = new Client({
    host: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT, 10) || 5432,
    database: dbName,
    user: adminUser,
    password: adminPassword,
  });

  await client.connect();

  try {
    const roleIdent = client.escapeIdentifier(roleName);
    const dbIdent = client.escapeIdentifier(dbName);
    const adminIdent = client.escapeIdentifier(adminUser);

    const { password: appPassword, explicit: hasExplicitPassword } = resolveAppPassword(roleName);

    const { rows } = await client.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [roleName]);
    const roleExists = rows.length > 0;

    if (!roleExists) {
      const passwordLiteral = client.escapeLiteral(appPassword);
      await client.query(
        `CREATE ROLE ${roleIdent} WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN PASSWORD ${passwordLiteral}`
      );
      console.log(`Rol "${roleName}" creado con privilegios mínimos (contraseña ${hasExplicitPassword ? 'configurada desde entorno' : 'generada automáticamente'}).`);
    } else {
      const passwordClause = hasExplicitPassword
        ? ` PASSWORD ${client.escapeLiteral(appPassword)}`
        : '';
      await client.query(
        `ALTER ROLE ${roleIdent} WITH NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT LOGIN${passwordClause}`
      );
      console.log(`Rol "${roleName}" actualizado con privilegios mínimos.`);
    }

    // Revocar CREATE en public para impedir DDL en runtime (incluye PUBLIC en PG < 15)
    await client.query(`REVOKE CREATE ON SCHEMA public FROM PUBLIC`);
    await client.query(`REVOKE CREATE ON SCHEMA public FROM ${roleIdent}`);

    // Permisos de conexión y esquema
    await client.query(`GRANT CONNECT ON DATABASE ${dbIdent} TO ${roleIdent}`);
    await client.query(`GRANT USAGE ON SCHEMA public TO ${roleIdent}`);

    // Permisos DML en tablas y secuencias existentes
    await client.query(`GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${roleIdent}`);
    await client.query(`GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${roleIdent}`);

    // Permisos por defecto para futuras tablas y secuencias creadas por el admin
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${adminIdent} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${roleIdent}`
    );
    await client.query(
      `ALTER DEFAULT PRIVILEGES FOR ROLE ${adminIdent} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${roleIdent}`
    );

    console.log(`Privilegios DML aplicados sobre la base "${dbName}" (esquema public) para "${roleName}".`);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('Error configurando rol de aplicación:', err.message);
  process.exit(1);
});
