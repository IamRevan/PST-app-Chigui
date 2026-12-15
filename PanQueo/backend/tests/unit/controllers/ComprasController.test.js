const ComprasController = require('../../../src/controllers/ComprasController');
const prisma = require('../../../src/config/prisma').default;

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: {
    lista_compras: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    detalle_lista_compras: {
      findMany: jest.fn(),
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    lotes_ingredientes: {
      createManyAndReturn: jest.fn(),
    },
    movimientos_inventario: {
      createMany: jest.fn(),
    },
    $queryRaw: jest.fn(),
    $transaction: jest.fn(),
  },
}));

const hoyVET = () =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const diasDesdeHoy = (delta) => {
  const d = new Date(`${hoyVET()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

const isoToUtcDate = (iso) => new Date(`${iso}T00:00:00.000Z`);

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('ComprasController Unit Tests (RF-02)', () => {
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$queryRaw.mockResolvedValue([]);
    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  describe('listarListas', () => {
    it('lista compras filtradas por estado y serializa DetalleListaCompras con Ingrediente', async () => {
      const now = new Date('2026-12-01T10:00:00Z');
      prisma.lista_compras.findMany.mockResolvedValue([
        {
          id_lista: 3,
          fecha_creacion: isoToUtcDate('2026-12-01'),
          estado_lista: 'En_Progreso',
          observaciones: 'Compra semanal',
          created_at: now,
          updated_at: now,
          detalle_lista_compras: [
            {
              id_detalle_lista: 10,
              id_lista: 3,
              id_ingrediente: 2,
              cantidad_sugerida: makeDecimal(5),
              cantidad_comprada: makeDecimal(2.5),
              precio_estimado_unitario: makeDecimal(4.2),
              created_at: now,
              updated_at: now,
              ingredientes: {
                id_ingrediente: 2,
                nombre_ing: 'Harina',
                stock_minimo: makeDecimal(3),
                unidad_medida: 'Kg',
                id_proveedor: null,
                categoria: 'Secos',
                created_at: now,
                updated_at: now,
              },
            },
          ],
        },
      ]);

      await ComprasController.listarListas({ query: { estado: 'En Progreso' } }, res);

      expect(prisma.lista_compras.findMany).toHaveBeenCalledWith({
        where: { estado_lista: 'En_Progreso' },
        include: {
          detalle_lista_compras: {
            include: { ingredientes: true },
          },
        },
        orderBy: [{ fecha_creacion: 'desc' }, { id_lista: 'desc' }],
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: [
          {
            id_lista: 3,
            fecha_creacion: '2026-12-01',
            estado_lista: 'En Progreso',
            observaciones: 'Compra semanal',
            created_at: now,
            updated_at: now,
            DetalleListaCompras: [
              {
                id_detalle_lista: 10,
                id_lista: 3,
                id_ingrediente: 2,
                cantidad_sugerida: 5,
                cantidad_comprada: 2.5,
                precio_estimado_unitario: 4.2,
                created_at: now,
                updated_at: now,
                Ingrediente: {
                  id_ingrediente: 2,
                  nombre_ing: 'Harina',
                  stock_minimo: 3,
                  unidad_medida: 'Kg',
                  id_proveedor: null,
                  categoria: 'Secos',
                  created_at: now,
                  updated_at: now,
                },
              },
            ],
          },
        ],
      });
    });

    it('retorna 400 si el filtro estado es inválido', async () => {
      await ComprasController.listarListas({ query: { estado: 'Invalido' } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lista_compras.findMany).not.toHaveBeenCalled();
    });
  });

  describe('crearLista', () => {
    it('crea lista y detalles en transacción con timestamps explícitos y retorna 201', async () => {
      const now = new Date();
      prisma.lista_compras.create.mockResolvedValue({ id_lista: 7 });
      prisma.detalle_lista_compras.createMany.mockResolvedValue({ count: 1 });
      prisma.lista_compras.findUnique.mockResolvedValue({
        id_lista: 7,
        fecha_creacion: isoToUtcDate('2026-12-10'),
        estado_lista: 'Borrador',
        observaciones: 'Urgente',
        created_at: now,
        updated_at: now,
        detalle_lista_compras: [],
      });

      await ComprasController.crearLista(
        {
          body: {
            observaciones: 'Urgente',
            fecha_creacion: '2026-12-10',
            detalles: [
              {
                id_ingrediente: 1,
                cantidad_sugerida: '12.5',
                precio_estimado_unitario: '2.00',
              },
            ],
          },
        },
        res
      );

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.lista_compras.create).toHaveBeenCalledWith({
        data: {
          fecha_creacion: isoToUtcDate('2026-12-10'),
          estado_lista: 'Borrador',
          observaciones: 'Urgente',
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        },
      });
      expect(prisma.detalle_lista_compras.createMany).toHaveBeenCalledWith({
        data: [
          {
            id_lista: 7,
            id_ingrediente: 1,
            cantidad_sugerida: 12.5,
            cantidad_comprada: 0,
            precio_estimado_unitario: 2,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        ],
      });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          id_lista: 7,
          fecha_creacion: '2026-12-10',
          estado_lista: 'Borrador',
          DetalleListaCompras: [],
        }),
      });
    });

    it('retorna 400 si algún detalle tiene cantidad_sugerida <= 0', async () => {
      await ComprasController.crearLista(
        {
          body: {
            detalles: [{ id_ingrediente: 1, cantidad_sugerida: 0 }],
          },
        },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('actualizarLista', () => {
    it('bloquea revertir una lista Completada a Borrador (idempotencia RF-02)', async () => {
      prisma.lista_compras.findUnique.mockResolvedValue({
        id_lista: 1,
        estado_lista: 'Completada',
      });

      await ComprasController.actualizarLista(
        { params: { id: 1 }, body: { estado_lista: 'Borrador' } },
        res
      );

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.lista_compras.findUnique).toHaveBeenCalledWith({
        where: { id_lista: 1 },
      });
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lista_compras.update).not.toHaveBeenCalled();
    });

    it('bloquea modificar ítems de una lista Completada y cambiar estado directo a Completada', async () => {
      prisma.lista_compras.findUnique.mockResolvedValueOnce({
        id_lista: 1,
        estado_lista: 'Completada',
      });

      await ComprasController.actualizarLista(
        { params: { id: '1' }, body: { detalles: [{ id_ingrediente: 1, cantidad_sugerida: 2 }] } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lista_compras.update).not.toHaveBeenCalled();

      jest.clearAllMocks();
      prisma.$queryRaw.mockResolvedValue([]);
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      prisma.lista_compras.findUnique.mockResolvedValueOnce({
        id_lista: 2,
        estado_lista: 'Borrador',
      });

      await ComprasController.actualizarLista(
        { params: { id: '2' }, body: { estado_lista: 'Completada' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lista_compras.update).not.toHaveBeenCalled();
    });

    it('actualiza estado a En Progreso y reemplaza detalles en transacción', async () => {
      const now = new Date();
      prisma.lista_compras.findUnique
        .mockResolvedValueOnce({ id_lista: 4, estado_lista: 'Borrador' })
        .mockResolvedValueOnce({
          id_lista: 4,
          fecha_creacion: isoToUtcDate('2026-12-14'),
          estado_lista: 'En_Progreso',
          observaciones: 'En mercado',
          created_at: now,
          updated_at: now,
          detalle_lista_compras: [],
        });
      prisma.lista_compras.update.mockResolvedValue({ id_lista: 4 });
      prisma.detalle_lista_compras.deleteMany.mockResolvedValue({ count: 1 });
      prisma.detalle_lista_compras.createMany.mockResolvedValue({ count: 1 });

      await ComprasController.actualizarLista(
        {
          params: { id: '4' },
          body: {
            estado_lista: 'En Progreso',
            observaciones: 'En mercado',
            detalles: [{ id_ingrediente: 3, cantidad_sugerida: 4, cantidad_comprada: 2 }],
          },
        },
        res
      );

      expect(prisma.lista_compras.update).toHaveBeenCalledWith({
        where: { id_lista: 4 },
        data: {
          estado_lista: 'En_Progreso',
          observaciones: 'En mercado',
          updated_at: expect.any(Date),
        },
      });
      expect(prisma.detalle_lista_compras.deleteMany).toHaveBeenCalledWith({
        where: { id_lista: 4 },
      });
      expect(prisma.detalle_lista_compras.createMany).toHaveBeenCalledWith({
        data: [
          {
            id_lista: 4,
            id_ingrediente: 3,
            cantidad_sugerida: 4,
            cantidad_comprada: 2,
            precio_estimado_unitario: null,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        ],
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          id_lista: 4,
          estado_lista: 'En Progreso',
          DetalleListaCompras: [],
        }),
      });
    });
  });

  describe('completarLista', () => {
    it('omite ítems con cantidad_comprada === 0 (sin caer a cantidad_sugerida), guarda moneda USD y registra movimientos', async () => {
      const now = new Date();
      const hoy = hoyVET();
      const fechaFutura = diasDesdeHoy(90);

      prisma.lista_compras.findUnique.mockResolvedValue({
        id_lista: 5,
        estado_lista: 'Borrador',
      });
      prisma.detalle_lista_compras.findMany.mockResolvedValue([
        {
          id_ingrediente: 1,
          cantidad_sugerida: makeDecimal(10),
          cantidad_comprada: makeDecimal(0),
          precio_estimado_unitario: makeDecimal(5),
        },
        {
          id_ingrediente: 2,
          cantidad_sugerida: makeDecimal(10),
          cantidad_comprada: makeDecimal(6),
          precio_estimado_unitario: makeDecimal(3.5),
        },
      ]);
      prisma.lista_compras.update.mockResolvedValue({
        id_lista: 5,
        fecha_creacion: isoToUtcDate(hoy),
        estado_lista: 'Completada',
        observaciones: null,
        created_at: now,
        updated_at: now,
      });
      prisma.lotes_ingredientes.createManyAndReturn.mockResolvedValue([
        {
          id_lote: 99,
          id_ingrediente: 2,
          cantidad_actual: makeDecimal(6),
          cantidad_inicial: makeDecimal(6),
        },
      ]);
      prisma.movimientos_inventario.createMany.mockResolvedValue({ count: 1 });

      await ComprasController.completarLista(
        { params: { id: 5 }, body: { fecha_venc: fechaFutura }, usuario: { id_usuario: 12 } },
        res
      );

      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(prisma.lista_compras.findUnique).toHaveBeenCalledWith({
        where: { id_lista: 5 },
      });
      expect(prisma.detalle_lista_compras.findMany).toHaveBeenCalledWith({
        where: { id_lista: 5 },
      });
      expect(prisma.lotes_ingredientes.createManyAndReturn).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            id_ingrediente: 2,
            cantidad_actual: 6,
            cantidad_inicial: 6,
            fecha_ingreso: isoToUtcDate(hoy),
            fecha_venc: isoToUtcDate(fechaFutura),
            precio_compra_unitario: 3.5,
            moneda: 'USD',
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          }),
        ],
      });
      expect(prisma.movimientos_inventario.createMany).toHaveBeenCalledWith({
        data: [
          {
            id_ingrediente: 2,
            id_lote: 99,
            id_pedido: null,
            tipo: 'compra',
            cantidad_delta: 6,
            stock_resultante: 6,
            motivo: 'Ingreso por lista de compras #5',
            usuario_id: 12,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        ],
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          id_lista: 5,
          estado_lista: 'Completada',
          fecha_creacion: hoy,
        }),
      });
    });

    it('rechaza fecha_venc pasada en zona VET', async () => {
      prisma.lista_compras.findUnique.mockResolvedValue({
        id_lista: 5,
        estado_lista: 'Borrador',
      });

      await ComprasController.completarLista(
        { params: { id: 5 }, body: { fecha_venc: diasDesdeHoy(-2) } },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lotes_ingredientes.createManyAndReturn).not.toHaveBeenCalled();
      expect(prisma.lista_compras.update).not.toHaveBeenCalled();
    });

    it('rechaza completar una lista que ya está Completada', async () => {
      prisma.lista_compras.findUnique.mockResolvedValue({
        id_lista: 5,
        estado_lista: 'Completada',
      });

      await ComprasController.completarLista(
        { params: { id: 5 }, body: {} },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.lista_compras.update).not.toHaveBeenCalled();
    });
  });
});
