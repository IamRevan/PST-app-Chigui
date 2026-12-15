const mockPrisma = {
  $transaction: jest.fn((fn) => fn(mockPrisma)),
  usuarios: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    update: jest.fn(),
  },
};

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('../../../src/services/AuditService', () => ({
  registrarEvento: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../src/services/SessionService', () => ({
  revocarTodasLasSesiones: jest.fn().mockResolvedValue(undefined),
}));

const prisma = require('../../../src/config/prisma').default;
const { registrarEvento } = require('../../../src/services/AuditService');
const SessionService = require('../../../src/services/SessionService');
const AdminController = require('../../../src/controllers/AdminController');

const crearUsuario = (extra = {}) => ({
  id_usuario: 3,
  nombre: 'Ana',
  apellido: 'Pérez',
  email: 'ana@example.com',
  telefono: '123',
  rol: 'vendedor',
  activo: true,
  email_verificado_at: new Date(),
  mfa_enabled: false,
  created_at: new Date(),
  ...extra,
});

describe('AdminController', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((fn) => fn(mockPrisma));
    prisma.usuarios.update.mockImplementation(async ({ where, data }) =>
      crearUsuario({ id_usuario: where.id_usuario, ...data })
    );
    req = {
      usuario: { id_usuario: 1, rol: 'admin' },
      params: {},
      body: {},
      headers: {},
    };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  describe('listarUsuarios', () => {
    test('devuelve la lista serializada', async () => {
      prisma.usuarios.findMany.mockResolvedValue([crearUsuario()]);

      await AdminController.listarUsuarios(req, res);

      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: [expect.objectContaining({ id: 3, rol: 'vendedor', activo: true })],
      });
    });
  });

  describe('cambiarRol', () => {
    test('asigna el rol y registra el evento', async () => {
      const objetivo = crearUsuario();
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      prisma.usuarios.update.mockResolvedValue({ ...objetivo, rol: 'cocinero' });
      req.params.id = '3';
      req.body.rol = 'cocinero';

      await AdminController.cambiarRol(req, res);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 3 },
        data: expect.objectContaining({ rol: 'cocinero', updated_at: expect.any(Date) }),
      });
      expect(registrarEvento).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'rol_cambiado',
        detalle: { actor_id: 1, de: 'vendedor', a: 'cocinero' },
      }));
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('rechaza un rol inválido sin consultar la base', async () => {
      req.params.id = '3';
      req.body.rol = 'superadmin';

      await AdminController.cambiarRol(req, res);

      expect(prisma.usuarios.findUnique).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ROL_INVALIDO' }));
    });

    test('no permite cambiarse el rol a uno mismo', async () => {
      const objetivo = crearUsuario({ id_usuario: 1 });
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      req.params.id = '1';
      req.body.rol = 'desarrollador';

      await AdminController.cambiarRol(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ROL_PROPIO' }));
      expect(prisma.usuarios.update).not.toHaveBeenCalled();
    });

    test('no quita el rol al último administrador activo', async () => {
      const objetivo = crearUsuario({ id_usuario: 9, rol: 'admin' });
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      prisma.usuarios.count.mockResolvedValue(0);
      req.params.id = '9';
      req.body.rol = 'vendedor';

      await AdminController.cambiarRol(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ULTIMO_ADMIN' }));
      expect(prisma.usuarios.update).not.toHaveBeenCalled();
    });
  });

  describe('cambiarEstado', () => {
    test('desactiva una cuenta, revoca sus sesiones activas y audita actor_id', async () => {
      const objetivo = crearUsuario();
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      prisma.usuarios.update.mockResolvedValue({ ...objetivo, activo: false });
      req.params.id = '3';
      req.body.activo = false;

      await AdminController.cambiarEstado(req, res);

      expect(prisma.$transaction).toHaveBeenCalled();
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 3 },
        data: expect.objectContaining({ activo: false, updated_at: expect.any(Date) }),
      });
      expect(SessionService.revocarTodasLasSesiones).toHaveBeenCalledWith(
        3,
        'usuario_desactivado',
        null,
        { transaction: mockPrisma }
      );
      expect(registrarEvento).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'usuario_desactivado',
        detalle: { actor_id: 1, activo: false },
      }));
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('activar una cuenta no revoca sesiones', async () => {
      const objetivo = crearUsuario({ activo: false });
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      prisma.usuarios.update.mockResolvedValue({ ...objetivo, activo: true });
      req.params.id = '3';
      req.body.activo = true;

      await AdminController.cambiarEstado(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 3 },
        data: expect.objectContaining({ activo: true, updated_at: expect.any(Date) }),
      });
      expect(SessionService.revocarTodasLasSesiones).not.toHaveBeenCalled();
      expect(registrarEvento).toHaveBeenCalledWith(expect.objectContaining({
        tipo: 'usuario_activado',
        detalle: { actor_id: 1, activo: true },
      }));
    });

    test('rechaza un valor no booleano', async () => {
      req.params.id = '3';
      req.body.activo = 'no';

      await AdminController.cambiarEstado(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ESTADO_INVALIDO' }));
    });

    test('no permite desactivar la propia cuenta', async () => {
      const objetivo = crearUsuario({ id_usuario: 1 });
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      req.params.id = '1';
      req.body.activo = false;

      await AdminController.cambiarEstado(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CUENTA_PROPIA' }));
    });

    test('no desactiva al último administrador activo', async () => {
      const objetivo = crearUsuario({ id_usuario: 9, rol: 'admin' });
      prisma.usuarios.findUnique.mockResolvedValue(objetivo);
      prisma.usuarios.count.mockResolvedValue(0);
      req.params.id = '9';
      req.body.activo = false;

      await AdminController.cambiarEstado(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ULTIMO_ADMIN' }));
    });
  });
});
