#!/usr/bin/env node
/**
 * scripts/setup-db.js
 * Ejecuta: prisma migrate deploy (o reset) -> npx tsx prisma/seed.ts
 * Compatible con Windows PowerShell 5.1 (sin &&)
 */

const path = require('path');
const { execSync } = require('child_process');
require('dotenv').config({ path: path.resolve(__dirname, '../.env') });

const args = process.argv.slice(2);
const isReset = args.includes('--reset');
const npxCmd = process.platform === 'win32' ? 'npx.cmd' : 'npx';

if (!process.env.DATABASE_URL) {
  const user = encodeURIComponent(process.env.DB_ADMIN_USER || process.env.DB_USER || 'postgres');
  const password = encodeURIComponent(process.env.DB_ADMIN_PASSWORD || process.env.DB_PASSWORD || '');
  const host = process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || '5432', 10) || 5432;
  const dbName = process.env.DB_NAME || 'panqueo';
  const auth = password ? `${user}:${password}` : user;
  process.env.DATABASE_URL = `postgresql://${auth}@${host}:${port}/${dbName}?schema=public`;
}

const run = (cmd) => {
  console.log(`\n▶ ${cmd}\n`);
  execSync(cmd, { stdio: 'inherit', cwd: path.resolve(__dirname, '..'), env: process.env });
};

try {
  if (isReset) {
    run(`${npxCmd} prisma migrate reset --force --skip-seed`);
  } else {
    run(`${npxCmd} prisma migrate deploy`);
  }

  run(`${npxCmd} tsx prisma/seed.ts`);

  console.log('\n✅ Base de datos lista.\n');
} catch (err) {
  console.error('\n❌ Error durante la configuración:', err.message);
  process.exit(1);
}
