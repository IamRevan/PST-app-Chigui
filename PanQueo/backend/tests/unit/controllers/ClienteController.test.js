const ClienteController = require('../../../src/controllers/ClienteController');
const { Cliente, Pedido } = require('../../../src/models');

jest.mock('../../../src/models', () => ({
  Cliente: {
    findAndCountAll: jest.fn(),
    findByPk: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  },
  Pedido: {
    findAll: jest.fn(),
    count: jest.fn(),
  },
  DetallePedido: {},
  Receta: {},
}));

describe('ClienteController', () => {
  let req;
  let res;
  let next;

  beforeEach(() => {
    jest.clearAllMocks();
    req = { query: {}, params: {}, body: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      headersSent: false,
    };
    next = jest.fn();
  });

  describe('listar', () => {
    it('should return list of clientes successfully with sanitized pagination', async () => {
      req.query = { page: '-5', limit: '9999' };
      Cliente.findAndCountAll.mockResolvedValue({
        rows: [{ id_cliente: 1, nombre: 'Juan' }],
        count: 1,
      });

      await ClienteController.listar(req, res, next);

      expect(Cliente.findAndCountAll).toHaveBeenCalledWith(expect.objectContaining({
        limit: 200,
        offset: 0,
      }));
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: {
          clientes: [{ id_cliente: 1, nombre: 'Juan' }],
          total: 1,
          pagina: 1,
          totalPaginas: 1,
        },
      });
    });

    it('should handle error when findAndCountAll fails', async () => {
      Cliente.findAndCountAll.mockRejectedValue(new Error('DB Error'));

      await ClienteController.listar(req, res, next);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        status: 'error',
        message: 'Error al listar clientes',
      });
    });
  });

  describe('obtener', () => {
    it('should return cliente if found', async () => {
      req.params.id = 1;
      const clienteMock = { id_cliente: 1, nombre: 'Juan' };
      Cliente.findByPk.mockResolvedValue(clienteMock);

      await ClienteController.obtener(req, res, next);

      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: clienteMock });
    });

    it('should return 404 if cliente not found', async () => {
      req.params.id = 999;
      Cliente.findByPk.mockResolvedValue(null);

      await ClienteController.obtener(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ status: 'error', message: 'Cliente no encontrado' });
    });
  });

  describe('crear', () => {
    it('should create a new client when cedula is unique', async () => {
      req.body = { nombre: 'Maria', apellido: 'Perez', cedula: '12345' };
      Cliente.findOne.mockResolvedValue(null);
      Cliente.create.mockResolvedValue({ id_cliente: 2, ...req.body });

      await ClienteController.crear(req, res, next);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: { id_cliente: 2, nombre: 'Maria', apellido: 'Perez', cedula: '12345' },
      });
    });

    it('should return 400 when cedula already exists', async () => {
      req.body = { cedula: '12345' };
      Cliente.findOne.mockResolvedValue({ id_cliente: 1, cedula: '12345' });

      await ClienteController.crear(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
    });
  });

  describe('actualizar', () => {
    it('should update client when found and strip puntos_fidelidad (anti mass-assignment)', async () => {
      req.params.id = 1;
      req.body = { nombre: 'Juan Updated', puntos_fidelidad: 99999 };
      const clienteMock = {
        id_cliente: 1,
        nombre: 'Juan',
        update: jest.fn().mockResolvedValue(true),
      };
      Cliente.findByPk.mockResolvedValue(clienteMock);

      await ClienteController.actualizar(req, res, next);

      expect(clienteMock.update).toHaveBeenCalledWith({ nombre: 'Juan Updated' });
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: clienteMock });
    });

    it('should return 404 when client to update is not found', async () => {
      req.params.id = 999;
      Cliente.findByPk.mockResolvedValue(null);

      await ClienteController.actualizar(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
    });
  });

  describe('eliminar', () => {
    it('should return 409 if client has associated pedidos', async () => {
      req.params.id = 1;
      Cliente.findByPk.mockResolvedValue({ id_cliente: 1, destroy: jest.fn() });
      Pedido.count.mockResolvedValue(3);

      await ClienteController.eliminar(req, res, next);

      expect(res.status).toHaveBeenCalledWith(409);
    });
  });

  describe('historial', () => {
    it('should return 404 when client does not exist', async () => {
      req.params.id = 999;
      Cliente.findByPk.mockResolvedValue(null);

      await ClienteController.historial(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(Pedido.findAll).not.toHaveBeenCalled();
    });

    it('should return purchase history including DetallePedido and Receta', async () => {
      req.params.id = 1;
      const pedidosMock = [{ id_pedido: 10, costo_total: 100 }];
      Cliente.findByPk.mockResolvedValue({ id_cliente: 1 });
      Pedido.findAll.mockResolvedValue(pedidosMock);

      await ClienteController.historial(req, res, next);

      expect(Pedido.findAll).toHaveBeenCalledWith(expect.objectContaining({
        where: { id_cliente: 1 },
        include: expect.any(Array),
      }));
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: pedidosMock });
    });

    it('should handle error when findAll fails', async () => {
      req.params.id = 1;
      Cliente.findByPk.mockResolvedValue({ id_cliente: 1 });
      Pedido.findAll.mockRejectedValue(new Error('DB Error'));

      await ClienteController.historial(req, res, next);

      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
