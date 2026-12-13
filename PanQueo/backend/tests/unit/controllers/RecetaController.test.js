const RecetaController = require('../../../src/controllers/RecetaController');
const { Receta, RecetaIngrediente, Ingrediente, DetallePedido, Pedido } = require('../../../src/models');
const sequelize = require('../../../src/config/database');

jest.mock('../../../src/models', () => ({
  Receta: {
    create: jest.fn(),
    findByPk: jest.fn(),
  },
  RecetaIngrediente: {
    bulkCreate: jest.fn(),
    destroy: jest.fn(),
  },
  DetallePedido: {
    count: jest.fn(),
  },
  Pedido: {
    count: jest.fn(),
  },
  Ingrediente: {},
}));

jest.mock('../../../src/config/database', () => ({
  transaction: jest.fn(),
}));

describe('RecetaController', () => {
  let mockTransaction;
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();

    mockTransaction = {
      commit: jest.fn().mockResolvedValue(),
      rollback: jest.fn().mockResolvedValue(),
    };

    sequelize.transaction.mockResolvedValue(mockTransaction);

    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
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

      const mockRecetaCreada = {
        id_receta: 10,
        nombre_receta: 'Pan de Bono',
        instrucciones: 'Hornear a 180C',
        rendimiento: '12 unidades',
      };
      const mockRecetaCompleta = { ...mockRecetaCreada, RecetaIngredientes: [] };

      Receta.create.mockResolvedValue(mockRecetaCreada);
      RecetaIngrediente.bulkCreate.mockResolvedValue([]);
      Receta.findByPk.mockResolvedValue(mockRecetaCompleta);

      await RecetaController.crear(req, res);

      expect(Receta.create).toHaveBeenCalledWith(
        {
          nombre_receta: 'Pan de Bono',
          instrucciones: 'Hornear a 180C',
          rendimiento: '12 unidades',
        },
        { transaction: mockTransaction }
      );
      expect(RecetaIngrediente.bulkCreate).toHaveBeenCalledWith(
        [
          { id_receta: 10, id_ingrediente: 1, cantidad_requerida: 500 },
          { id_receta: 10, id_ingrediente: 2, cantidad_requerida: 200 },
        ],
        { transaction: mockTransaction }
      );
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: mockRecetaCompleta });
    });

    it('debe retornar 400 si falta nombre_receta o cantidad_requerida <= 0', async () => {
      req = { body: { nombre_receta: '' } };
      await RecetaController.crear(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);

      jest.clearAllMocks();
      sequelize.transaction.mockResolvedValue(mockTransaction);
      req = {
        body: {
          nombre_receta: 'Torta',
          ingredientes: [{ id_ingrediente: 1, cantidad_requerida: 0 }],
        },
      };
      await RecetaController.crear(req, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });

    it('debe crear una receta sin ingredientes cuando ingredientes es undefined o []', async () => {
      req = { body: { nombre_receta: 'Pan Campesino' } };
      const mockRecetaCreada = { id_receta: 12, nombre_receta: 'Pan Campesino' };
      const mockRecetaCompleta = { ...mockRecetaCreada, RecetaIngredientes: [] };

      Receta.create.mockResolvedValue(mockRecetaCreada);
      Receta.findByPk.mockResolvedValue(mockRecetaCompleta);

      await RecetaController.crear(req, res);

      expect(RecetaIngrediente.bulkCreate).not.toHaveBeenCalled();
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('debe revertir la transacción si falla Receta.create y retornar estado 500', async () => {
      req = {
        body: {
          nombre_receta: 'Pan Fallido',
          ingredientes: [{ id_ingrediente: 1, cantidad_requerida: 100 }],
        },
      };
      Receta.create.mockRejectedValue(new Error('Error de BD'));

      await RecetaController.crear(req, res);

      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe('eliminar', () => {
    it('debe retornar 409 si la receta está referenciada en pedidos legacy (Pedido.id_receta)', async () => {
      req = { params: { id: 5 } };
      Receta.findByPk.mockResolvedValue({ id_receta: 5, destroy: jest.fn() });
      DetallePedido.count.mockResolvedValue(0);
      Pedido.count.mockResolvedValue(2);

      await RecetaController.eliminar(req, res);

      expect(DetallePedido.count).toHaveBeenCalledWith({ where: { id_receta: 5 }, transaction: mockTransaction });
      expect(Pedido.count).toHaveBeenCalledWith({ where: { id_receta: 5 }, transaction: mockTransaction });
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(409);
    });

    it('debe eliminar la receta si no tiene referencias en DetallePedido ni Pedido', async () => {
      req = { params: { id: 6 } };
      const mockReceta = { id_receta: 6, destroy: jest.fn().mockResolvedValue(true) };
      Receta.findByPk.mockResolvedValue(mockReceta);
      DetallePedido.count.mockResolvedValue(0);
      Pedido.count.mockResolvedValue(0);
      RecetaIngrediente.destroy.mockResolvedValue(1);

      await RecetaController.eliminar(req, res);

      expect(RecetaIngrediente.destroy).toHaveBeenCalledWith({ where: { id_receta: 6 }, transaction: mockTransaction });
      expect(mockReceta.destroy).toHaveBeenCalledWith({ transaction: mockTransaction });
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
      expect(res.json).toHaveBeenCalledWith({ status: 'success', message: 'Producto eliminado' });
    });
  });
});
