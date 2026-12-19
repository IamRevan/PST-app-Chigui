const mockPrisma = {
  $transaction: jest.fn((fn) => fn(mockPrisma)),
  usuarios: {
    findMany: jest.fn(),
    findUnique: jest.fn(),
    count: jest.fn(),
    create: jest.fn(),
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

const bcrypt = require('bcryptjs');
const prisma = require('../../../src/config/prisma').default;
const { registrarEvento } = require('../../../src/services/AuditService');
const SessionService = require('../../../src/services/SessionService');
const { authorize } = require('../../../src/middleware/auth');
const AdminController = require('../../../src/controllers/AdminController');
const adminRouter = require('../../../src/routes/admin');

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

  describe('crearUsuario', () => {
    test('crea un usuario verificado (201) con bcrypt 12 rounds y registra auditoría', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(null);
      prisma.usuarios.create.mockImplementation(async ({ data }) =>
        crearUsuario({
          id_usuario: 42,
          ...data,
        })
      );

      req.body = {
        nombre: 'María',
        apellido: 'Gómez',
        email: 'Maria.Gomez@PanQueo.test',
        telefono: '04141234567',
        password: 'ClaveSegura_Horno#2026!',
        rol: 'cocinero',
      };

      await AdminController.crearUsuario(req, res);

      expect(prisma.usuarios.findUnique).toHaveBeenCalledWith({
        where: { email: 'maria.gomez@panqueo.test' },
      });
      expect(prisma.usuarios.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          nombre: 'María',
          apellido: 'Gómez',
          email: 'maria.gomez@panqueo.test',
          telefono: '04141234567',
          rol: 'cocinero',
          activo: true,
          email_verificado_at: expect.any(Date),
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        }),
      });

      const hashGuardado = prisma.usuarios.create.mock.calls[0][0].data.password;
      expect(hashGuardado).toMatch(/^\$2[aby]\$12\$/);
      expect(await bcrypt.compare('ClaveSegura_Horno#2026!', hashGuardado)).toBe(true);

      expect(registrarEvento).toHaveBeenCalledWith(
        expect.objectContaining({
          id_usuario: 42,
          email: 'maria.gomez@panqueo.test',
          tipo: 'usuario_creado_admin',
          exito: true,
          detalle: { actor_id: 1, rol: 'cocinero', activo: true },
        })
      );
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        message: 'Usuario creado correctamente.',
        data: {
          user: expect.objectContaining({
            id: 42,
            email: 'maria.gomez@panqueo.test',
            rol: 'cocinero',
            activo: true,
            email_verificado: true,
          }),
        },
      });
    });

    test('rechaza email duplicado con 409 EMAIL_YA_REGISTRADO', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario({ email: 'duplicado@panqueo.test' }));
      req.body = {
        nombre: 'Luis',
        apellido: 'Rojas',
        email: 'duplicado@panqueo.test',
        telefono: '04129998877',
        password: 'ClaveSegura_Horno#2026!',
        rol: 'vendedor',
      };

      await AdminController.crearUsuario(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', code: 'EMAIL_YA_REGISTRADO' })
      );
      expect(prisma.usuarios.create).not.toHaveBeenCalled();
    });

    test('rechaza password inválida por esquema (400 VALIDACION_ERROR) y por política (400)', async () => {
      req.body = {
        nombre: 'Luis',
        apellido: 'Rojas',
        email: 'luis@panqueo.test',
        telefono: '04129998877',
        password: 'corta',
      };

      await AdminController.crearUsuario(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', code: 'VALIDACION_ERROR' })
      );
      expect(prisma.usuarios.create).not.toHaveBeenCalled();

      jest.clearAllMocks();
      req.body = {
        nombre: 'Luis',
        apellido: 'Rojas',
        email: 'luis.rojas@panqueo.test',
        telefono: '04129998877',
        password: 'luis_password_segura_99',
      };

      await AdminController.crearUsuario(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', code: 'PASSWORD_PERSONAL' })
      );
      expect(prisma.usuarios.create).not.toHaveBeenCalled();
    });

    test('bloquea rol no autorizado con 403 en el middleware de administración y expone POST /usuarios', () => {
      const middleware = authorize('admin', 'desarrollador');
      const next = jest.fn();
      const vendedorReq = { usuario: { id_usuario: 7, rol: 'vendedor' } };

      middleware(vendedorReq, res, next);

      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({ status: 'error', code: 'NO_AUTORIZADO' })
      );

      const postUsuariosLayer = adminRouter.stack.find(
        (layer) => layer.route?.path === '/usuarios' && layer.route?.methods?.post
      );
      expect(postUsuariosLayer).toBeDefined();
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
