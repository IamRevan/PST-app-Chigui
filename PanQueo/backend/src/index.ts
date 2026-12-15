import type { Server } from 'http';
import app from './app';
import prisma, { disconnectPrisma } from './config/prisma';
import { iniciarSincronizacionTasas, detenerSincronizacionTasas } from './services/TasaSyncScheduler';
import EmailService from './services/EmailService';

interface IndexConfigShape {
  port: string | number;
  nodeEnv: string;
  mail: {
    host: string;
    port: number;
  };
}

// eslint-disable-next-line @typescript-eslint/no-require-imports
const config = require('./config/config') as IndexConfigShape;

let server: Server | null = null;
let cerrando = false;

const apagar = async (senal: string): Promise<void> => {
  if (cerrando) return;
  cerrando = true;
  console.log(`[server] Señal ${senal} recibida. Cerrando servidor...`);
  detenerSincronizacionTasas();

  try {
    if (server) {
      const activeServer = server;
      await new Promise<void>((resolve) => activeServer.close(() => resolve()));
    }
    await disconnectPrisma();
    process.exit(0);
  } catch (error: unknown) {
    console.error('[server] Error durante el cierre:', error);
    process.exit(1);
  }
};

process.on('SIGTERM', () => {
  void apagar('SIGTERM');
});
process.on('SIGINT', () => {
  void apagar('SIGINT');
});

const start = async (): Promise<void> => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('Conexión a PostgreSQL establecida correctamente');

    const port = Number(config.port) || 3000;
    server = app.listen(port, () => {
      console.log(`PanQueo API corriendo en puerto ${port}`);
      console.log(`Entorno: ${config.nodeEnv}`);
      console.log('Usar "npm run migrate" para ejecutar migraciones');
    });

    // Tasas BCV (USD y EUR): consulta al arrancar y luego cada hora
    iniciarSincronizacionTasas();

    // Correo transaccional: no bloquea el arranque; solo informa del estado.
    if (EmailService.estaConfigurado()) {
      void EmailService.verificarConexion().then((resultado) => {
        if (resultado.ok) console.log(`[mail] SMTP listo (${config.mail.host}:${config.mail.port})`);
      });
    } else {
      console.warn('[mail] SMTP no configurado: los correos de verificación y recuperación no se enviarán.');
      if (config.nodeEnv === 'production') {
        console.warn('[mail] Configura SMTP_HOST, SMTP_USER, SMTP_PASS y MAIL_FROM antes de usar la recuperación en producción.');
      }
    }
  } catch (error: unknown) {
    console.error('Error al iniciar:', error);
    process.exit(1);
  }
};

void start();
