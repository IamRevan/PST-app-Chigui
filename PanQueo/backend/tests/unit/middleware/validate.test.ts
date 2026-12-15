process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: {
    $queryRaw: jest.fn().mockResolvedValue([{ '?column?': 1 }]),
    $disconnect: jest.fn().mockResolvedValue(undefined),
  },
}));

import http from 'http';
import type { AddressInfo } from 'net';
import type { NextFunction, Request, Response } from 'express';
import { z } from 'zod';
import validate, { validate as validateNamed } from '../../../src/middleware/validate';
import {
  ajusteStockSchema,
  cancelarPedidoSchema,
  clienteCreateSchema,
  compraCreateSchema,
  ingredienteCreateSchema,
  loginSchema,
  loteCreateSchema,
  pagoPedidoSchema,
  pedidoCreateSchema,
  proveedorCreateSchema,
  recetaCreateSchema,
  registerSchema,
  tasaCreateSchema,
} from '../../../src/validators/schemas';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const app = require('../../../src/app');

const crearResMock = () => {
  const res = {
    status: jest.fn().mockReturnThis(),
    json: jest.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: jest.Mock;
    json: jest.Mock;
  };
};

describe('middleware/validate', () => {
  test('exporta validate como named export y default export', () => {
    expect(typeof validate).toBe('function');
    expect(validate).toBe(validateNamed);
  });

  test('paso exitoso con coerción y limpieza asigna valores parseados a req y llama next()', () => {
    const middleware = validate({
      body: z.object({
        nombre: z.string().trim().min(1),
        cantidad: z.coerce.number().positive(),
        extra_no_permitido: z.string().optional(),
      }),
      query: z.object({
        page: z.coerce.number().int().positive(),
      }),
      params: z.object({
        id: z.coerce.number().int().positive(),
      }),
    });

    const req = {
      body: { nombre: '  Harina Pan  ', cantidad: '12.5', campo_desconocido: 'ignorado' },
      query: { page: '3' },
      params: { id: '42' },
    } as unknown as Request;
    const res = crearResMock();
    const next = jest.fn() as unknown as NextFunction;

    middleware(req, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
    expect(req.body).toEqual({ nombre: 'Harina Pan', cantidad: 12.5 });
    expect(req.query).toEqual({ page: 3 });
    expect(req.params).toEqual({ id: 42 });
  });

  test('rechaza con HTTP 400 y código VALIDACION_ERROR cuando el body es inválido', () => {
    const middleware = validate({ body: tasaCreateSchema });

    const req = {
      body: { valor_bs_por_usd: -10, valor_bs_por_eur: 'no-es-numero' },
      query: {},
      params: {},
    } as unknown as Request;
    const res = crearResMock();
    const next = jest.fn() as unknown as NextFunction;

    middleware(req, res, next);

    expect(next).not.toHaveBeenCalled();
    expect(res.status).toHaveBeenCalledWith(400);
    expect(res.json).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'error',
        code: 'VALIDACION_ERROR',
        message: 'La tasa USD debe ser un número mayor a 0',
        errors: expect.arrayContaining([
          expect.objectContaining({
            field: 'valor_bs_por_usd',
            location: 'body',
          }),
          expect.objectContaining({
            field: 'valor_bs_por_eur',
            location: 'body',
          }),
        ]),
      }),
    );
  });

  test('acepta campos opcionales/nullables reales usados por Web y Móvil', () => {
    expect(
      proveedorCreateSchema.safeParse({
        nombre: 'Molinos Unidos',
        telefono: null,
        direccion: '',
        correo: '',
      }).success,
    ).toBe(true);

    expect(
      clienteCreateSchema.safeParse({
        nombre: 'María',
        apellido: 'Gómez',
        cedula: 'V-12345678',
        telefono: null,
        direccion: null,
      }).success,
    ).toBe(true);

    expect(
      tasaCreateSchema.safeParse({
        valor_bs_por_usd: '52.4',
        valor_bs_por_eur: '',
        fuente_referencia: null,
      }).data,
    ).toEqual({
      valor_bs_por_usd: 52.4,
      valor_bs_por_eur: null,
      fuente_referencia: null,
    });

    expect(
      ingredienteCreateSchema.safeParse({
        nombre_ing: 'Azúcar',
        unidad_medida: 'Kg',
        stock_minimo: '5',
        categoria: null,
        id_proveedor: '',
      }).data,
    ).toEqual({
      nombre_ing: 'Azúcar',
      unidad_medida: 'Kg',
      stock_minimo: 5,
      categoria: null,
      id_proveedor: null,
    });

    expect(
      loteCreateSchema.safeParse({
        id_ingrediente: '1',
        cantidad_actual: '20',
        fecha_ingreso: '2026-12-01',
        fecha_venc: '2026-12-30',
        precio_compra_unitario: null,
        moneda: 'USD',
      }).success,
    ).toBe(true);

    expect(
      ajusteStockSchema.safeParse({
        id_lote: '3',
        nueva_cantidad: 0,
        motivo: null,
      }).success,
    ).toBe(true);

    expect(
      recetaCreateSchema.safeParse({
        nombre_receta: 'Ponqué Vainilla',
        rendimiento: 12,
        precio_sugerido: '',
      }).data,
    ).toEqual({
      nombre_receta: 'Ponqué Vainilla',
      rendimiento: '12',
      precio_sugerido: null,
    });

    expect(
      pedidoCreateSchema.safeParse({
        id_cliente: 1,
        fecha_entrega: '2026-12-20',
        detalles: [{ id_receta: 2, cantidad: 3, precio_unitario: 15 }],
        observaciones: null,
        direccion_delivery: null,
      }).success,
    ).toBe(true);

    expect(
      pagoPedidoSchema.safeParse({
        monto: '25.5',
        metodo_pago: 'Zelle',
        referencia: null,
        observaciones: null,
      }).data,
    ).toEqual({
      monto: 25.5,
      moneda: 'USD',
      metodo_pago: 'Zelle',
      referencia: null,
      observaciones: null,
    });

    expect(cancelarPedidoSchema.safeParse({}).data).toEqual({
      reintegrar_inventario: true,
    });

    expect(
      compraCreateSchema.safeParse({
        observaciones: null,
        detalles: [{ id_ingrediente: 1, cantidad_sugerida: 5, precio_estimado_unitario: null }],
      }).success,
    ).toBe(true);

    expect(
      loginSchema.safeParse({ email: ' Admin@Panqueo.com ', password: 'secret' }).data,
    ).toEqual({ email: 'admin@panqueo.com', password: 'secret' });

    expect(
      registerSchema.safeParse({
        nombre: 'Ana',
        apellido: 'Pérez',
        email: 'ana@panqueo.com',
        telefono: '04141234567',
        password: 'clave_larga_segura',
      }).success,
    ).toBe(true);
  });
});

describe('Swagger / OpenAPI endpoints', () => {
  let server: http.Server;
  let baseUrl: string;

  beforeAll(async () => {
    server = http.createServer(app);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  test('GET /api/docs.json devuelve OpenAPI 3.0.3 con los paths reales', async () => {
    const response = await fetch(`${baseUrl}/api/docs.json`);
    expect(response.status).toBe(200);

    const spec = (await response.json()) as {
      openapi: string;
      info: { title: string };
      paths: Record<string, unknown>;
    };
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info.title).toBe('PanQueo API');
    expect(spec.paths).toHaveProperty('/health');
    expect(spec.paths).toHaveProperty('/auth/login');
    expect(spec.paths).toHaveProperty('/pedidos');
    expect(spec.paths).toHaveProperty('/inventario/lotes');
    expect(Object.keys(spec.paths).length).toBeGreaterThanOrEqual(30);
  });

  test('GET /api/docs/ responde 200 con la interfaz Swagger UI', async () => {
    const response = await fetch(`${baseUrl}/api/docs/`);
    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('PanQueo API Docs');
  });
});
