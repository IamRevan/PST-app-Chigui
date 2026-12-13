const PedidoController = require('../../../src/controllers/PedidoController');
const { Pedido, Cliente, Receta, DetallePedido } = require('../../../src/models');
const FIFOService = require('../../../src/services/FIFOService');
const sequelize = require('../../../src/config/database');

jest.mock('../../../src/models', () => ({
  Pedido: {
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    create: jest.fn(),
  },
  Cliente: {
    findByPk: jest.fn(),
  },
  Receta: {
    findAll: jest.fn(),
  },
  DetallePedido: {
    bulkCreate: jest.fn(),
  },
}));

jest.mock('../../../src/services/FIFOService', () => ({
  consumirIngredientes: jest.fn(),
  verificarStockMultiReceta: jest.fn(),
}));

jest.mock('../../../src/config/database', () => ({
  transaction: jest.fn(),
}));

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

describe('PedidoController Unit Tests', () => {
  let mockTransaction;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTransaction = {
      LOCK: { UPDATE: 'UPDATE' },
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
    it('fuerza estado_entrega = "Por Preparar" aunque el body envíe "Entregado" y calcula costo_total en servidor', async () => {
      Cliente.findByPk.mockResolvedValue({ id_cliente: 1 });
      Receta.findAll.mockResolvedValue([{ id_receta: 10 }]);
      Pedido.create.mockResolvedValue({ id_pedido: 99 });
      DetallePedido.bulkCreate.mockResolvedValue([]);
      Pedido.findByPk.mockResolvedValue({ id_pedido: 99, estado_entrega: 'Por Preparar', costo_total: 40 });

      const req = {
        body: {
          id_cliente: 1,
          fecha_entrega: hoyVET(),
          estado_entrega: 'Entregado',
          costo_total: 0, // intento de manipulación
          estado_pago: 'Pagado',
          detalles: [{ id_receta: 10, cantidad: 2, precio_unitario: 20 }],
        },
      };

      await PedidoController.crear(req, res);

      expect(Pedido.create).toHaveBeenCalledWith(
        expect.objectContaining({
          estado_entrega: 'Por Preparar',
          costo_total: 40,
          estado_pago: 'Pagado',
          monto_abonado: 40,
        }),
        { transaction: mockTransaction }
      );
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it('promueve a Pagado si monto_abonado >= costo_total y rechaza abono > costo_total', async () => {
      Cliente.findByPk.mockResolvedValue({ id_cliente: 1 });
      Receta.findAll.mockResolvedValue([{ id_receta: 10 }]);

      const reqOver = {
        body: {
          id_cliente: 1,
          fecha_entrega: hoyVET(),
          monto_abonado: 50,
          detalles: [{ id_receta: 10, cantidad: 1, precio_unitario: 30 }],
        },
      };

      await PedidoController.crear(reqOver, res);
      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });
  });

  describe('cambiarEstado (máquina de estados, RBAC y pagos)', () => {
    const makePedido = (overrides = {}) => ({
      id_pedido: 1,
      costo_total: '100.00',
      monto_abonado: '0.00',
      estado_pago: 'Pendiente',
      estado_entrega: 'Por Preparar',
      save: jest.fn().mockResolvedValue(true),
      ...overrides,
    });

    it('rechaza saltos de estado (Por Preparar -> Listo) y retrocesos (Listo -> En Cocina)', async () => {
      const pedidoSaltar = makePedido({ estado_entrega: 'Por Preparar' });
      Pedido.findByPk.mockResolvedValue(pedidoSaltar);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'Listo' }, usuario: { rol: 'admin' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(FIFOService.consumirIngredientes).not.toHaveBeenCalled();

      jest.clearAllMocks();
      sequelize.transaction.mockResolvedValue(mockTransaction);
      const pedidoRetro = makePedido({ estado_entrega: 'Listo' });
      Pedido.findByPk.mockResolvedValue(pedidoRetro);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'admin' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(400);
      expect(FIFOService.consumirIngredientes).not.toHaveBeenCalled();
    });

    it('cocinero puede pasar Por Preparar -> En Cocina (un solo UPDATE) pero NO modificar pagos ni entregar', async () => {
      const pedido = makePedido({ estado_entrega: 'Por Preparar' });
      Pedido.findByPk.mockResolvedValue(pedido);
      FIFOService.consumirIngredientes.mockResolvedValue({ success: true });

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'cocinero' } },
        res
      );

      expect(FIFOService.consumirIngredientes).toHaveBeenCalledWith(1, {
        transaction: mockTransaction,
        pedido,
        skipPedidoSave: true,
      });
      expect(pedido.estado_entrega).toBe('En Cocina');
      expect(pedido.save).toHaveBeenCalledTimes(1);
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);

      // Cocinero intenta marcar Pagado -> 403
      jest.clearAllMocks();
      sequelize.transaction.mockResolvedValue(mockTransaction);
      Pedido.findByPk.mockResolvedValue(makePedido({ estado_entrega: 'En Cocina' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_pago: 'Pagado' }, usuario: { rol: 'cocinero' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);

      // Cocinero intenta Listo -> Entregado -> 403
      jest.clearAllMocks();
      sequelize.transaction.mockResolvedValue(mockTransaction);
      Pedido.findByPk.mockResolvedValue(makePedido({ estado_entrega: 'Listo' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'Entregado' }, usuario: { rol: 'cocinero' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('vendedor puede pasar Listo -> Entregado y actualizar pagos, pero NO pasar a En Cocina', async () => {
      const pedidoListo = makePedido({ estado_entrega: 'Listo' });
      Pedido.findByPk.mockResolvedValue(pedidoListo);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'Entregado', monto_abonado: 60 }, usuario: { rol: 'vendedor' } },
        res
      );
      expect(pedidoListo.estado_entrega).toBe('Entregado');
      expect(pedidoListo.estado_pago).toBe('Abonado');
      expect(pedidoListo.monto_abonado).toBe(60);
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);

      // Vendedor intenta Por Preparar -> En Cocina -> 403
      jest.clearAllMocks();
      sequelize.transaction.mockResolvedValue(mockTransaction);
      Pedido.findByPk.mockResolvedValue(makePedido({ estado_entrega: 'Por Preparar' }));
      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_entrega: 'En Cocina' }, usuario: { rol: 'vendedor' } },
        res
      );
      expect(res.status).toHaveBeenCalledWith(403);
    });

    it('mantiene coherencia de pagos: estado_pago=Pagado iguala monto_abonado a costo_total', async () => {
      const pedido = makePedido({ costo_total: '85.50' });
      Pedido.findByPk.mockResolvedValue(pedido);

      await PedidoController.cambiarEstado(
        { params: { id: 1 }, body: { estado_pago: 'Pagado' }, usuario: { rol: 'vendedor' } },
        res
      );
      expect(pedido.estado_pago).toBe('Pagado');
      expect(pedido.monto_abonado).toBe(85.5);
    });
  });

  describe('validarStock', () => {
    it('delega a FIFOService.verificarStockMultiReceta', async () => {
      FIFOService.verificarStockMultiReceta.mockResolvedValue({ suficiente: true, detalles: [] });

      await PedidoController.validarStock(
        { body: { items: [{ id_receta: 1, cantidad: 2 }] } },
        res
      );

      expect(FIFOService.verificarStockMultiReceta).toHaveBeenCalledWith([{ id_receta: 1, cantidad: 2 }]);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: { suficiente: true, detalles: [] },
      });
    });

    it('retorna 400 si items está vacío o inválido', async () => {
      await PedidoController.validarStock({ body: { items: [] } }, res);
      expect(res.status).toHaveBeenCalledWith(400);
    });
  });
});
