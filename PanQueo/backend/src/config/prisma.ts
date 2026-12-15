import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

dotenv.config({ override: false });

const buildDatabaseUrl = (): string => {
  const isTest = process.env.NODE_ENV === 'test';
  if (!isTest && process.env.DATABASE_URL) {
    return process.env.DATABASE_URL;
  }

  const dbName = isTest
    ? (process.env.DB_TEST_NAME || 'panqueo_test')
    : (process.env.DB_NAME || 'panqueo');
  const user = encodeURIComponent(process.env.DB_USER || 'postgres');
  const password = encodeURIComponent(process.env.DB_PASSWORD || '');
  const host = process.env.DB_HOST || 'localhost';
  const port = parseInt(process.env.DB_PORT || '5432', 10) || 5432;
  const auth = password ? `${user}:${password}` : user;
  const sslParam =
    process.env.NODE_ENV === 'production' && process.env.DB_SSL_REJECT_UNAUTHORIZED === 'false'
      ? '&sslmode=no-verify'
      : process.env.NODE_ENV === 'production'
        ? '&sslmode=require'
        : '';

  return `postgresql://${auth}@${host}:${port}/${dbName}?schema=public${sslParam}`;
};

const globalForPrisma = globalThis as unknown as {
  __panqueoPrisma?: PrismaClient;
};

export const prisma: PrismaClient =
  globalForPrisma.__panqueoPrisma ??
  new PrismaClient({
    datasources: {
      db: {
        url: buildDatabaseUrl(),
      },
    },
  });

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.__panqueoPrisma = prisma;
}

export const disconnectPrisma = async (): Promise<void> => {
  await prisma.$disconnect();
};

export default prisma;
