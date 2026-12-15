import fs from 'fs';
import path from 'path';
import express, { NextFunction, Request, Response, Router } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import cookieParser from 'cookie-parser';
import yaml from 'js-yaml';
import swaggerUi from 'swagger-ui-express';
import prisma from './config/prisma';
import { requireHttps } from './middleware/security';

interface AppConfigShape {
  nodeEnv: string;
  auth: {
    trustProxy: boolean | number | string;
    corsOrigins: string[];
    appUrl: string;
  };
}

interface AppHttpError extends Error {
  type?: string;
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const routes = require('./routes') as Router;
// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('./config/config') as AppConfigShape;

const app = express();

app.disable('x-powered-by');
app.set('trust proxy', config.auth.trustProxy);

app.use(
  helmet({
    contentSecurityPolicy: false, // API JSON: la CSP se sirve desde el frontend
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }),
);

const origenPermitido = (origin?: string): boolean => {
  if (!origin) return true; // apps nativas / curl no envían Origin
  if (config.auth.corsOrigins.includes(origin)) return true;

  try {
    const appUrl = new URL(config.auth.appUrl);
    if (appUrl.origin === origin) return true;
  } catch {
    // APP_URL inválida: se ignora
  }

  if (config.nodeEnv !== 'production') {
    return /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|192\.168\.\d{1,3}\.\d{1,3}|10\.\d{1,3}\.\d{1,3}\.\d{1,3})(:\d+)?$/.test(
      origin,
    );
  }

  return false;
};

app.use(
  cors({
    origin: (origin, callback) => {
      if (origenPermitido(origin)) return callback(null, true);
      return callback(new Error('Origen no permitido por CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-CSRF-Token', 'X-Client-Type', 'Cache-Control', 'Pragma'],
    exposedHeaders: ['RateLimit', 'RateLimit-Policy', 'RateLimit-Limit', 'RateLimit-Remaining', 'RateLimit-Reset', 'Retry-After'],
    maxAge: 600,
  }),
);

app.use(requireHttps);
app.use(morgan(config.nodeEnv === 'development' ? 'dev' : 'combined'));
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());

app.use('/api', routes);

app.get('/api/health', async (_req: Request, res: Response): Promise<void> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({ status: 'success', message: 'PanQueo API funcionando', version: '1.0.0' });
  } catch {
    res.status(503).json({
      status: 'error',
      code: 'DB_NO_DISPONIBLE',
      message: 'Base de datos no disponible',
    });
  }
});

if (config.nodeEnv !== 'production') {
  const openApiPath = path.resolve(__dirname, '..', 'docs', 'openapi.yaml');
  const openApiSpec = yaml.load(fs.readFileSync(openApiPath, 'utf8')) as swaggerUi.JsonObject;

  app.get('/api/docs.json', (_req: Request, res: Response): void => {
    res.json(openApiSpec);
  });

  app.use(
    '/api/docs',
    swaggerUi.serve,
    swaggerUi.setup(openApiSpec, { customSiteTitle: 'PanQueo API Docs' }),
  );
}

app.use((_req: Request, res: Response): void => {
  res.status(404).json({ status: 'error', message: 'Ruta no encontrada' });
});

app.use((err: AppHttpError, _req: Request, res: Response, _next: NextFunction): void => {
  if (String(err?.message || '').includes('CORS')) {
    res.status(403).json({
      status: 'error',
      code: 'CORS_NO_PERMITIDO',
      message: 'Origen no permitido.',
    });
    return;
  }

  if (err?.type === 'entity.too.large') {
    res.status(413).json({
      status: 'error',
      code: 'CARGA_DEMASIADO_GRANDE',
      message: 'La solicitud supera el tamaño permitido.',
    });
    return;
  }

  console.error(err?.stack);
  res.status(500).json({ status: 'error', message: 'Error interno del servidor' });
});

export = app;
