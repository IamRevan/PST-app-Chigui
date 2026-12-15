const ClienteController = require('../../../src/controllers/ClienteController');
const prisma = require('../../../src/config/prisma').default;

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: {
    clientes: {
      findMany: jest.fn(),
      count: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    pedidos: {
      findMany: jest.fn(),
      count: jest.fn(),
    },
  },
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
      prisma.clientes.findMany.mockResolvedValue([{ id_cliente: 1, nombre: 'Juan' }]);
      prisma.clientes.count.mockResolvedValue(1);

      await ClienteController.listar(req, res, next);

      expect(prisma.clientes.findMany).toHaveBeenCalledWith({
        where: {},
        take: 200,
        skip: 0,
        orderBy: { nombre: 'asc' },
      });
      expect(prisma.clientes.count).toHaveBeenCalledWith({ where: {} });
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

    it('should apply case-insensitive OR filter when search is provided', async () => {
      req.query = { search: 'juan', page: '2', limit: '10' };
      prisma.clientes.findMany.mockResolvedValue([]);
      prisma.clientes.count.mockResolvedValue(0);

      await ClienteController.listar(req, res, next);

      const expectedWhere = {
        OR: [
          { nombre: { contains: 'juan', mode: 'insensitive' } },
          { apellido: { contains: 'juan', mode: 'insensitive' } },
          { cedula: { contains: 'juan', mode: 'insensitive' } },
          { telefono: { contains: 'juan', mode: 'insensitive' } },
        ],
      };

      expect(prisma.clientes.findMany).toHaveBeenCalledWith({
        where: expectedWhere,
        take: 10,
        skip: 10,
        orderBy: { nombre: 'asc' },
      });
      expect(prisma.clientes.count).toHaveBeenCalledWith({ where: expectedWhere });
    });

    it('should handle error when findMany fails', async () => {
      prisma.clientes.findMany.mockRejectedValue(new Error('DB Error'));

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
      prisma.clientes.findUnique.mockResolvedValue(clienteMock);

      await ClienteController.obtener(req, res, next);

      expect(prisma.clientes.findUnique).toHaveBeenCalledWith({
        where: { id_cliente: 1 },
      });
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: clienteMock });
    });

    it('should return 404 if id is not a positive integer', async () => {
      req.params.id = 'abc';

      await ClienteController.obtener(req, res, next);

      expect(prisma.clientes.findUnique).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ status: 'error', message: 'Cliente no encontrado' });
    });

    it('should return 404 if cliente not found', async () => {
      req.params.id = 999;
      prisma.clientes.findUnique.mockResolvedValue(null);

      await ClienteController.obtener(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith({ status: 'error', message: 'Cliente no encontrado' });
    });
  });

  describe('crear', () => {
    it('should create a new client when cedula is unique', async () => {
      req.body = { nombre: 'Maria', apellido: 'Perez', cedula: '12345', telefono: '0414-0000000' };
      prisma.clientes.findUnique.mockResolvedValue(null);
      prisma.clientes.create.mockResolvedValue({ id_cliente: 2, ...req.body });

      await ClienteController.crear(req, res, next);

      expect(prisma.clientes.findUnique).toHaveBeenCalledWith({ where: { cedula: '12345' } });
      expect(prisma.clientes.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          nombre: 'Maria',
          apellido: 'Perez',
          cedula: '12345',
          telefono: '0414-0000000',
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        }),
      });
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: { id_cliente: 2, nombre: 'Maria', apellido: 'Perez', cedula: '12345', telefono: '0414-0000000' },
      });
    });

    it('should return 400 when cedula already exists', async () => {
      req.body = { cedula: '12345' };
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1, cedula: '12345' });

      await ClienteController.crear(req, res, next);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith({
        status: 'error',
        message: 'La cédula ya está registrada',
      });
      expect(prisma.clientes.create).not.toHaveBeenCalled();
    });
  });

  describe('actualizar', () => {
    it('should update client when found and strip puntos_fidelidad (anti mass-assignment)', async () => {
      req.params.id = 1;
      req.body = { nombre: 'Juan Updated', puntos_fidelidad: 99999 };
      const existingMock = { id_cliente: 1, nombre: 'Juan' };
      const updatedMock = { id_cliente: 1, nombre: 'Juan Updated' };
      prisma.clientes.findUnique.mockResolvedValue(existingMock);
      prisma.clientes.update.mockResolvedValue(updatedMock);

      await ClienteController.actualizar(req, res, next);

      expect(prisma.clientes.update).toHaveBeenCalledWith({
        where: { id_cliente: 1 },
        data: {
          nombre: 'Juan Updated',
          updated_at: expect.any(Date),
        },
      });
      expect(res.json).toHaveBeenCalledWith({ status: 'success', data: updatedMock });
    });

    it('should return 404 when client to update is not found', async () => {
      req.params.id = 999;
      prisma.clientes.findUnique.mockResolvedValue(null);

      await ClienteController.actualizar(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(prisma.clientes.update).not.toHaveBeenCalled();
    });
  });

  describe('eliminar', () => {
    it('should return 404 if client does not exist', async () => {
      req.params.id = 999;
      prisma.clientes.findUnique.mockResolvedValue(null);

      await ClienteController.eliminar(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(prisma.pedidos.count).not.toHaveBeenCalled();
      expect(prisma.clientes.delete).not.toHaveBeenCalled();
    });

    it('should return 409 if client has associated pedidos', async () => {
      req.params.id = 1;
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1 });
      prisma.pedidos.count.mockResolvedValue(3);

      await ClienteController.eliminar(req, res, next);

      expect(prisma.pedidos.count).toHaveBeenCalledWith({ where: { id_cliente: 1 } });
      expect(res.status).toHaveBeenCalledWith(409);
      expect(prisma.clientes.delete).not.toHaveBeenCalled();
    });

    it('should delete client when there are no associated pedidos', async () => {
      req.params.id = 1;
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1 });
      prisma.pedidos.count.mockResolvedValue(0);
      prisma.clientes.delete.mockResolvedValue({ id_cliente: 1 });

      await ClienteController.eliminar(req, res, next);

      expect(prisma.clientes.delete).toHaveBeenCalledWith({ where: { id_cliente: 1 } });
      expect(res.json).toHaveBeenCalledWith({ status: 'success', message: 'Cliente eliminado' });
    });
  });

  describe('historial', () => {
    it('should return 404 when client does not exist', async () => {
      req.params.id = 999;
      prisma.clientes.findUnique.mockResolvedValue(null);

      await ClienteController.historial(req, res, next);

      expect(res.status).toHaveBeenCalledWith(404);
      expect(prisma.pedidos.findMany).not.toHaveBeenCalled();
    });

    it('should return purchase history mapping DetallePedidos, Receta, Decimal, Date, and estado_entrega', async () => {
      req.params.id = 1;
      const pedidosPrismaMock = [
        {
          id_pedido: 10,
          id_cliente: 1,
          id_receta: 5,
          fecha_pedido: new Date('2026-12-15T00:00:00.000Z'),
          fecha_entrega: new Date('2026-12-16T00:00:00.000Z'),
          costo_total: { toString: () => '100.50', valueOf: () => 100.5 },
          monto_abonado: { toString: () => '50.00', valueOf: () => 50 },
          estado_pago: 'Abonado',
          estado_entrega: 'Por_Preparar',
          es_delivery: false,
          direccion_delivery: null,
          observaciones: null,
          pedido_detalles: [
            {
              id_detalle: 1,
              id_pedido: 10,
              id_receta: 5,
              cantidad: { toString: () => '2.00', valueOf: () => 2 },
              precio_unitario: { toString: () => '50.25', valueOf: () => 50.25 },
              recetas: { id_receta: 5, nombre_receta: 'Torta Tres Leches' },
            },
          ],
          recetas: { id_receta: 5, nombre_receta: 'Torta Tres Leches' },
        },
      ];
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1 });
      prisma.pedidos.findMany.mockResolvedValue(pedidosPrismaMock);

      await ClienteController.historial(req, res, next);

      expect(prisma.pedidos.findMany).toHaveBeenCalledWith({
        where: { id_cliente: 1 },
        include: {
          pedido_detalles: {
            include: {
              recetas: {
                select: { id_receta: true, nombre_receta: true },
              },
            },
          },
          recetas: {
            select: { id_receta: true, nombre_receta: true },
          },
        },
        orderBy: [{ fecha_pedido: 'desc' }, { id_pedido: 'desc' }],
      });
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: [
          {
            id_pedido: 10,
            id_cliente: 1,
            id_receta: 5,
            fecha_pedido: '2026-12-15',
            fecha_entrega: '2026-12-16',
            costo_total: 100.5,
            monto_abonado: 50,
            estado_pago: 'Abonado',
            estado_entrega: 'Por Preparar',
            es_delivery: false,
            direccion_delivery: null,
            observaciones: null,
            DetallePedidos: [
              {
                id_detalle: 1,
                id_pedido: 10,
                id_receta: 5,
                cantidad: 2,
                precio_unitario: 50.25,
                Receta: { id_receta: 5, nombre_receta: 'Torta Tres Leches' },
              },
            ],
            Receta: { id_receta: 5, nombre_receta: 'Torta Tres Leches' },
          },
        ],
      });
    });

    it('should handle error when findMany fails', async () => {
      req.params.id = 1;
      prisma.clientes.findUnique.mockResolvedValue({ id_cliente: 1 });
      prisma.pedidos.findMany.mockRejectedValue(new Error('DB Error'));

      await ClienteController.historial(req, res, next);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        status: 'error',
        message: 'Error al obtener historial',
      });
    });
  });
});
