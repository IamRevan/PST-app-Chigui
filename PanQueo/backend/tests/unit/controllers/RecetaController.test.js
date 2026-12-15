const RecetaController = require('../../../src/controllers/RecetaController');
const prisma = require('../../../src/config/prisma').default;
const AsistenteService = require('../../../src/services/AsistenteService');
const FIFOService = require('../../../src/services/FIFOService');

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: {
    recetas: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    receta_ingredientes: {
      createMany: jest.fn(),
      deleteMany: jest.fn(),
    },
    pedido_detalles: {
      count: jest.fn(),
    },
    pedidos: {
      count: jest.fn(),
    },
    $transaction: jest.fn(),
  },
}));

jest.mock('../../../src/services/AsistenteService', () => ({
  sugerirPrecios: jest.fn(),
}));

jest.mock('../../../src/services/FIFOService', () => ({
  verificarStockSuficiente: jest.fn(),
}));

const makeDecimal = (value) => ({
  toNumber: () => value,
  toString: () => String(value),
});

describe('RecetaController', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();

    prisma.$transaction.mockImplementation(async (callback) => callback(prisma));

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  describe('listar', () => {
    it('debe listar recetas ordenadas por nombre_receta con RecetaIngredientes e Ingrediente serializados', async () => {
      const now = new Date('2026-01-01T00:00:00Z');
      prisma.recetas.findMany.mockResolvedValue([
        {
          id_receta: 1,
          nombre_receta: 'Cachito',
          instrucciones: 'Hornear',
          rendimiento: '10 uds',
          precio_sugerido: makeDecimal(15.5),
          created_at: now,
          updated_at: now,
          receta_ingredientes: [
            {
              id_receta_ing: 11,
              id_receta: 1,
              id_ingrediente: 2,
              cantidad_requerida: makeDecimal(500),
              created_at: now,
              updated_at: now,
              ingredientes: {
                id_ingrediente: 2,
                nombre_ing: 'Harina',
                stock_minimo: makeDecimal(5),
                unidad_medida: 'g',
                id_proveedor: null,
                categoria: 'Secos',
                created_at: now,
                updated_at: now,
              },
            },
          ],
        },
      ]);

      await RecetaController.listar({}, res);

      expect(prisma.recetas.findMany).toHaveBeenCalledWith({
        include: {
          receta_ingredientes: {
            include: { ingredientes: true },
          },
        },
        orderBy: { nombre_receta: 'asc' },
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: [
          {
            id_receta: 1,
            nombre_receta: 'Cachito',
            instrucciones: 'Hornear',
            rendimiento: '10 uds',
            precio_sugerido: 15.5,
            created_at: now,
            updated_at: now,
            RecetaIngredientes: [
              {
                id_receta_ing: 11,
                id_receta: 1,
                id_ingrediente: 2,
                cantidad_requerida: 500,
                created_at: now,
                updated_at: now,
                Ingrediente: {
                  id_ingrediente: 2,
                  nombre_ing: 'Harina',
                  stock_minimo: 5,
                  unidad_medida: 'g',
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
  });

  describe('obtener', () => {
    it('debe retornar 404 si el id es inválido o la receta no existe', async () => {
      req = { params: { id: 'abc' } };
      await RecetaController.obtener(req, res);
      expect(res.status).toHaveBeenCalledWith(404);
      expect(prisma.recetas.findUnique).not.toHaveBeenCalled();

      jest.clearAllMocks();
      req = { params: { id: '99' } };
      prisma.recetas.findUnique.mockResolvedValue(null);
      await RecetaController.obtener(req, res);
      expect(prisma.recetas.findUnique).toHaveBeenCalledWith({
        where: { id_receta: 99 },
        include: { receta_ingredientes: { include: { ingredientes: true } } },
      });
      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('crear', () => {
    it('debe crear una receta con ingredientes exitosamente y retornar estado 201', async () => {
      req = {
        body: {
          nombre_receta: 'Pan de Bono',
          instrucciones: 'Hornear a 180C',
          rendimiento: '12 unidades',
          ingredientes: [
            { id_ingrediente: 1, cantidad_requerida: 500 },
            { id_ingrediente: 2, cantidad_requerida: 200 },
          ],
        },
      };

      const now = new Date();
      const mockRecetaCreada = {
        id_receta: 10,
        nombre_receta: 'Pan de Bono',
        instrucciones: 'Hornear a 180C',
        rendimiento: '12 unidades',
        precio_sugerido: null,
        created_at: now,
        updated_at: now,
      };
      const mockRecetaCompleta = { ...mockRecetaCreada, receta_ingredientes: [] };

      prisma.recetas.create.mockResolvedValue(mockRecetaCreada);
      prisma.receta_ingredientes.createMany.mockResolvedValue({ count: 2 });
      prisma.recetas.findUnique.mockResolvedValue(mockRecetaCompleta);

      await RecetaController.crear(req, res);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.recetas.create).toHaveBeenCalledWith({
        data: {
          nombre_receta: 'Pan de Bono',
          instrucciones: 'Hornear a 180C',
          rendimiento: '12 unidades',
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        },
      });
      expect(prisma.receta_ingredientes.createMany).toHaveBeenCalledWith({
        data: [
          {
            id_receta: 10,
            id_ingrediente: 1,
            cantidad_requerida: 500,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
          {
            id_receta: 10,
            id_ingrediente: 2,
            cantidad_requerida: 200,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        ],
      });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          ...mockRecetaCreada,
          RecetaIngredientes: [],
        },
      });
    });

    it('debe retornar 400 si falta nombre_receta, cantidad_requerida <= 0 o ingredientes duplicados', async () => {
      req = { body: { nombre_receta: '' } };
      await RecetaController.crear(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();

      jest.clearAllMocks();
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      req = {
        body: {
          nombre_receta: 'Torta',
          ingredientes: [{ id_ingrediente: 1, cantidad_requerida: 0 }],
        },
      };
      await RecetaController.crear(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();

      jest.clearAllMocks();
      prisma.$transaction.mockImplementation(async (callback) => callback(prisma));
      req = {
        body: {
          nombre_receta: 'Torta',
          ingredientes: [
            { id_ingrediente: 1, cantidad_requerida: 10 },
            { id_ingrediente: 1, cantidad_requerida: 5 },
          ],
        },
      };
      await RecetaController.crear(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('debe crear una receta sin ingredientes cuando ingredientes es undefined o []', async () => {
      req = { body: { nombre_receta: 'Pan Campesino' } };
      const now = new Date();
      const mockRecetaCreada = {
        id_receta: 12,
        nombre_receta: 'Pan Campesino',
        instrucciones: null,
        rendimiento: null,
        precio_sugerido: null,
        created_at: now,
        updated_at: now,
      };
      const mockRecetaCompleta = { ...mockRecetaCreada, receta_ingredientes: [] };

      prisma.recetas.create.mockResolvedValue(mockRecetaCreada);
      prisma.recetas.findUnique.mockResolvedValue(mockRecetaCompleta);

      await RecetaController.crear(req, res);

      expect(prisma.receta_ingredientes.createMany).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('debe propagar el fallo de transacción si falla recetas.create y retornar estado 500', async () => {
      req = {
        body: {
          nombre_receta: 'Pan Fallido',
          ingredientes: [{ id_ingrediente: 1, cantidad_requerida: 100 }],
        },
      };
      prisma.recetas.create.mockRejectedValue(new Error('Error de BD'));

      await RecetaController.crear(req, res);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(prisma.receta_ingredientes.createMany).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('simularCosto', () => {
    it('debe retornar 404 si la receta no existe', async () => {
      req = { params: { id: '999' } };
      prisma.recetas.findUnique.mockResolvedValue(null);

      await RecetaController.simularCosto(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(AsistenteService.sugerirPrecios).not.toHaveBeenCalled();
    });

    it('debe invocar AsistenteService.sugerirPrecios si la receta existe', async () => {
      req = { params: { id: '3' } };
      prisma.recetas.findUnique.mockResolvedValue({ id_receta: 3, nombre_receta: 'Golfeado' });
      const mockSugerencia = { precioSugerido: { USD: 5, Bs: 250 } };
      AsistenteService.sugerirPrecios.mockResolvedValue(mockSugerencia);

      await RecetaController.simularCosto(req, res);

      expect(AsistenteService.sugerirPrecios).toHaveBeenCalledWith(3);
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: mockSugerencia });
    });
  });

  describe('actualizar', () => {
    it('debe actualizar la receta y reemplazar ingredientes en transacción', async () => {
      req = {
        params: { id: '7' },
        body: {
          nombre_receta: 'Pan Especial',
          precio_sugerido: 18.25,
          ingredientes: [{ id_ingrediente: 4, cantidad_requerida: '250' }],
        },
      };
      const now = new Date();
      prisma.recetas.findUnique
        .mockResolvedValueOnce({ id_receta: 7, nombre_receta: 'Pan Viejo' })
        .mockResolvedValueOnce({
          id_receta: 7,
          nombre_receta: 'Pan Especial',
          instrucciones: null,
          rendimiento: null,
          precio_sugerido: makeDecimal(18.25),
          created_at: now,
          updated_at: now,
          receta_ingredientes: [],
        });
      prisma.recetas.update.mockResolvedValue({ id_receta: 7 });
      prisma.receta_ingredientes.deleteMany.mockResolvedValue({ count: 1 });
      prisma.receta_ingredientes.createMany.mockResolvedValue({ count: 1 });

      await RecetaController.actualizar(req, res);

      expect(prisma.recetas.update).toHaveBeenCalledWith({
        where: { id_receta: 7 },
        data: {
          nombre_receta: 'Pan Especial',
          precio_sugerido: 18.25,
          updated_at: expect.any(Date),
        },
      });
      expect(prisma.receta_ingredientes.deleteMany).toHaveBeenCalledWith({
        where: { id_receta: 7 },
      });
      expect(prisma.receta_ingredientes.createMany).toHaveBeenCalledWith({
        data: [
          {
            id_receta: 7,
            id_ingrediente: 4,
            cantidad_requerida: 250,
            created_at: expect.any(Date),
            updated_at: expect.any(Date),
          },
        ],
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: expect.objectContaining({
          id_receta: 7,
          nombre_receta: 'Pan Especial',
          precio_sugerido: 18.25,
          RecetaIngredientes: [],
        }),
      });
    });

    it('debe retornar 404 si la receta a actualizar no existe', async () => {
      req = { params: { id: '404' }, body: { nombre_receta: 'Nada' } };
      prisma.recetas.findUnique.mockResolvedValue(null);

      await RecetaController.actualizar(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(prisma.recetas.update).not.toHaveBeenCalled();
    });
  });

  describe('verificarStock', () => {
    it('debe consultar FIFOService.verificarStockSuficiente y retornar resultado', async () => {
      req = { params: { id: '8' } };
      FIFOService.verificarStockSuficiente.mockResolvedValue({ suficiente: true, detalles: [] });

      await RecetaController.verificarStock(req, res);

      expect(FIFOService.verificarStockSuficiente).toHaveBeenCalledWith(8);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: { suficiente: true, detalles: [] },
      });
    });
  });

  describe('eliminar', () => {
    it('debe retornar 409 si la receta está referenciada en pedidos legacy (pedidos.id_receta)', async () => {
      req = { params: { id: 5 } };
      prisma.recetas.findUnique.mockResolvedValue({ id_receta: 5 });
      prisma.pedido_detalles.count.mockResolvedValue(0);
      prisma.pedidos.count.mockResolvedValue(2);

      await RecetaController.eliminar(req, res);

      expect(prisma.pedido_detalles.count).toHaveBeenCalledWith({ where: { id_receta: 5 } });
      expect(prisma.pedidos.count).toHaveBeenCalledWith({ where: { id_receta: 5 } });
      expect(prisma.recetas.delete).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(409);
    });

    it('debe retornar 409 si la receta está referenciada en pedido_detalles', async () => {
      req = { params: { id: '5' } };
      prisma.recetas.findUnique.mockResolvedValue({ id_receta: 5 });
      prisma.pedido_detalles.count.mockResolvedValue(3);
      prisma.pedidos.count.mockResolvedValue(0);

      await RecetaController.eliminar(req, res);

      expect(prisma.recetas.delete).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(409);
    });

    it('debe retornar 404 si la receta no existe al eliminar', async () => {
      req = { params: { id: '99' } };
      prisma.recetas.findUnique.mockResolvedValue(null);

      await RecetaController.eliminar(req, res);

      expect(res.status).toHaveBeenCalledWith(404);
    });

    it('debe eliminar la receta si no tiene referencias en pedido_detalles ni pedidos', async () => {
      req = { params: { id: 6 } };
      prisma.recetas.findUnique.mockResolvedValue({ id_receta: 6 });
      prisma.pedido_detalles.count.mockResolvedValue(0);
      prisma.pedidos.count.mockResolvedValue(0);
      prisma.receta_ingredientes.deleteMany.mockResolvedValue({ count: 1 });
      prisma.recetas.delete.mockResolvedValue({ id_receta: 6 });

      await RecetaController.eliminar(req, res);

      expect(prisma.receta_ingredientes.deleteMany).toHaveBeenCalledWith({ where: { id_receta: 6 } });
      expect(prisma.recetas.delete).toHaveBeenCalledWith({ where: { id_receta: 6 } });
      expect(res.json).toHaveBeenCalledWith({ status: 'success', message: 'Producto eliminado' });
    });
  });
});
