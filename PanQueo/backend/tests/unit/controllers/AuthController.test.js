process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';

const mockPrisma = {
  $transaction: jest.fn((fn) => fn(mockPrisma)),
  usuarios: {
    findUnique: jest.fn(),
    findFirst: jest.fn(),
    create: jest.fn(),
    update: jest.fn(),
  },
  sesiones: {
    findMany: jest.fn(),
    findFirst: jest.fn(),
  },
  tokens_auth: {
    findFirst: jest.fn(),
    create: jest.fn(),
    updateMany: jest.fn().mockResolvedValue({ count: 1 }),
  },
  auth_eventos: {
    findMany: jest.fn(),
  },
};

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

jest.mock('jsonwebtoken', () => ({
  sign: jest.fn(() => 'mfa-token'),
  verify: jest.fn(),
}));

jest.mock('bcryptjs', () => ({
  compare: jest.fn().mockResolvedValue(true),
  hash: jest.fn().mockResolvedValue('$2a$12$hashedpassword'),
}));

jest.mock('../../../src/services/PasswordPolicy', () => ({
  validarPassword: jest.fn(),
}));

jest.mock('../../../src/services/AuditService', () => ({
  registrarEvento: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../../../src/services/SessionService', () => ({
  esClienteMovil: jest.fn(() => true),
  crearSesion: jest.fn(),
  serializarUsuario: jest.fn((usuario) => ({
    id: usuario.id_usuario,
    nombre: usuario.nombre,
    apellido: usuario.apellido,
    email: usuario.email,
    telefono: usuario.telefono,
    rol: usuario.rol,
    email_verificado: Boolean(usuario.email_verificado_at),
    mfa_habilitado: Boolean(usuario.mfa_enabled),
  })),
  revocarSesion: jest.fn(),
  revocarTodasLasSesiones: jest.fn(),
  limpiarCookies: jest.fn(),
}));

const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const prisma = require('../../../src/config/prisma').default;
const AuthController = require('../../../src/controllers/AuthController');
const { validarPassword } = require('../../../src/services/PasswordPolicy');
const SessionService = require('../../../src/services/SessionService');
const { registrarEvento } = require('../../../src/services/AuditService');
const TotpService = require('../../../src/services/TotpService');

const crearUsuario = (extra = {}) => ({
  id_usuario: 1,
  nombre: 'Ana',
  apellido: 'Pérez',
  email: 'ana@example.com',
  telefono: '+58 412 000 0000',
  password: '$2a$12$abcdefghijklmnopqrstuv',
  rol: 'admin',
  activo: true,
  email_verificado_at: new Date(),
  password_changed_at: new Date(),
  failed_login_attempts: 0,
  locked_until: null,
  mfa_enabled: false,
  mfa_secret: null,
  mfa_pending_secret: null,
  mfa_recovery_codes: null,
  mfa_last_step: null,
  pending_email: null,
  ...extra,
});

const respuestaSesion = () => ({
  token: 'jwt-session-token',
  csrfToken: 'csrf-token',
  sesionId: 'sesion-1',
  expira: new Date(Date.now() + 3600000),
});

describe('AuthController (endurecido)', () => {
  let req;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.$transaction.mockImplementation((fn) => fn(mockPrisma));
    prisma.tokens_auth.updateMany.mockResolvedValue({ count: 1 });
    prisma.usuarios.update.mockImplementation(async ({ where, data }) =>
      crearUsuario({ id_usuario: where.id_usuario, ...data })
    );
    bcrypt.compare.mockResolvedValue(true);
    bcrypt.hash.mockResolvedValue('$2a$12$hashedpassword');
    validarPassword.mockResolvedValue({ ok: true });
    req = { body: {}, headers: {}, method: 'POST', query: {} };
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
      cookie: jest.fn(),
      clearCookie: jest.fn(),
    };
    SessionService.esClienteMovil.mockReturnValue(true);
    SessionService.crearSesion.mockResolvedValue(respuestaSesion());
  });

  describe('register', () => {
    test('exige todos los campos obligatorios', async () => {
      req.body = { email: 'ana@example.com', password: 'frase larga y segura' };

      await AuthController.register(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'DATOS_REQUERIDOS' }));
    });

    test('valida el formato del correo', async () => {
      req.body = {
        nombre: 'Ana', apellido: 'Pérez', email: 'no-es-correo', telefono: '123', password: 'frase larga y segura',
      };

      await AuthController.register(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'EMAIL_INVALIDO' }));
    });

    test('aplica la política de contraseñas', async () => {
      validarPassword.mockResolvedValue({
        ok: false,
        codigo: 'PASSWORD_CORTA',
        message: 'La contraseña debe tener al menos 12 caracteres.',
      });
      req.body = {
        nombre: 'Ana', apellido: 'Pérez', email: 'ana@example.com', telefono: '123', password: 'corta',
      };

      await AuthController.register(req, res);

      expect(validarPassword).toHaveBeenCalledWith('corta', { email: 'ana@example.com', nombre: 'Ana' });
      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'PASSWORD_CORTA' }));
      expect(prisma.usuarios.create).not.toHaveBeenCalled();
    });

    test('no revela si el correo ya existe (respuesta genérica)', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario());
      req.body = {
        nombre: 'Ana', apellido: 'Pérez', email: 'ana@example.com', telefono: '123', password: 'frase larga y segura',
      };

      await AuthController.register(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'success',
        data: { requiere_verificacion: true },
      }));
      expect(prisma.usuarios.create).not.toHaveBeenCalled();
      expect(registrarEvento).toHaveBeenCalledWith(expect.objectContaining({ tipo: 'registro_duplicado', exito: false }));
    });

    test('crea el usuario sin verificar y genera token de verificación', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(null);
      prisma.usuarios.create.mockImplementation(async ({ data }) => crearUsuario(data));
      req.body = {
        nombre: 'Ana', apellido: 'Pérez', email: 'ana@example.com', telefono: '123', password: 'frase larga y segura',
      };

      await AuthController.register(req, res);

      expect(bcrypt.hash).toHaveBeenCalledWith('frase larga y segura', 12);
      expect(prisma.usuarios.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          nombre: 'Ana',
          email: 'ana@example.com',
          password: '$2a$12$hashedpassword',
          email_verificado_at: null,
          created_at: expect.any(Date),
          updated_at: expect.any(Date),
        }),
      });
      expect(prisma.tokens_auth.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          tipo: 'verificacion_email',
          id_usuario: 1,
          created_at: expect.any(Date),
        }),
      });
      expect(res.status).toHaveBeenCalledWith(201);
      const cuerpo = res.json.mock.calls[0][0];
      expect(cuerpo.data.requiere_verificacion).toBe(true);
      // Ya no se expone token de desarrollo: el enlace solo viaja por correo.
      expect(cuerpo.data.dev_token).toBeUndefined();
    });
  });

  describe('login', () => {
    test('exige correo y contraseña', async () => {
      req.body = { email: 'ana@example.com' };

      await AuthController.login(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'DATOS_REQUERIDOS' }));
    });

    test('responde genérico y compara contra un hash falso si el correo no existe', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(null);
      bcrypt.compare.mockResolvedValueOnce(false);
      req.body = { email: 'nadie@example.com', password: 'lo que sea' };

      await AuthController.login(req, res);

      expect(bcrypt.compare).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        code: 'CREDENCIALES_INVALIDAS',
        message: 'Correo o contraseña incorrectos.',
      }));
      expect(SessionService.crearSesion).not.toHaveBeenCalled();
    });

    test('cuenta el intento fallido atómicamente y responde genérico', async () => {
      const usuario = crearUsuario();
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      bcrypt.compare.mockResolvedValueOnce(false);
      req.body = { email: 'ana@example.com', password: 'incorrecta' };

      await AuthController.login(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({ failed_login_attempts: 1, updated_at: expect.any(Date) }),
      });
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CREDENCIALES_INVALIDAS' }));
    });

    test('bloquea la cuenta temporalmente tras demasiados intentos', async () => {
      const usuario = crearUsuario({
        locked_until: new Date(Date.now() + 10 * 60 * 1000),
      });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      req.body = { email: 'ana@example.com', password: 'incorrecta' };

      await AuthController.login(req, res);

      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CUENTA_BLOQUEADA' }));
    });

    test('exige verificar el correo antes de iniciar sesión', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario({ email_verificado_at: null }));
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(res.status).toHaveBeenCalledWith(403);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'EMAIL_NO_VERIFICADO' }));
      expect(SessionService.crearSesion).not.toHaveBeenCalled();
    });

    test('inicia sesión en móvil y devuelve token Bearer', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario());
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(SessionService.crearSesion).toHaveBeenCalledWith(expect.objectContaining({ via: 'bearer' }));
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'success',
        data: expect.objectContaining({ token: 'jwt-session-token', csrf_token: 'csrf-token' }),
      }));
    });

    test('inicia sesión en web sin exponer el token en el cuerpo', async () => {
      SessionService.esClienteMovil.mockReturnValue(false);
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario());
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(SessionService.crearSesion).toHaveBeenCalledWith(expect.objectContaining({ via: 'cookie' }));
      const cuerpo = res.json.mock.calls[0][0];
      expect(cuerpo.data.token).toBeUndefined();
      expect(cuerpo.data.csrf_token).toBe('csrf-token');
    });

    test('migra un hash bcrypt antiguo (costo 10) a costo 12 al iniciar sesión', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario({
        password: '$2a$10$abcdefghijklmnopqrstuv',
      }));
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(bcrypt.hash).toHaveBeenCalledWith('correcta', 12);
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({ password: '$2a$12$hashedpassword' }),
      });
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('no rehashea si el hash ya está en costo 12', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(crearUsuario({
        password: '$2a$12$abcdefghijklmnopqrstuv',
      }));
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(bcrypt.hash).not.toHaveBeenCalled();
    });

    test('pide el segundo factor cuando MFA está activo, sin reiniciar intentos fallidos y persistiendo jti', async () => {
      const usuario = crearUsuario({ mfa_enabled: true, failed_login_attempts: 2 });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(prisma.usuarios.update).not.toHaveBeenCalled();
      expect(prisma.tokens_auth.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          id_usuario: 1,
          tipo: 'mfa_challenge',
          created_at: expect.any(Date),
        }),
      });
      expect(jwt.sign).toHaveBeenCalledWith(
        expect.objectContaining({ id: 1, scope: 'mfa', jti: expect.any(String) }),
        expect.any(String),
        expect.objectContaining({ audience: 'mfa' })
      );
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'mfa_required',
        code: 'MFA_REQUERIDO',
        data: expect.objectContaining({ mfa_token: 'mfa-token' }),
      }));
      expect(SessionService.crearSesion).not.toHaveBeenCalled();
    });

    test('devuelve 500 sin filtrar detalles internos', async () => {
      prisma.usuarios.findUnique.mockRejectedValue(new Error('DB caída'));
      req.body = { email: 'ana@example.com', password: 'correcta' };

      await AuthController.login(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'ERROR_INTERNO' }));
    });
  });

  describe('verificación de correo', () => {
    test('rechaza un token inexistente o vencido', async () => {
      prisma.tokens_auth.findFirst.mockResolvedValue(null);
      req.body = { token: 'inventado' };

      await AuthController.verificarEmail(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'TOKEN_INVALIDO' }));
    });

    test('marca el correo como verificado y consume el token atómicamente', async () => {
      const usuario = crearUsuario({ email_verificado_at: null });
      const registro = {
        id_token: 10,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 3600000),
      };
      prisma.tokens_auth.findFirst.mockResolvedValue(registro);
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      req.body = { token: 'token-valido' };

      await AuthController.verificarEmail(req, res);

      expect(prisma.tokens_auth.updateMany).toHaveBeenCalledWith({
        where: { id_token: 10, usado_at: null },
        data: { usado_at: expect.any(Date) },
      });
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({ email_verificado_at: expect.any(Date), updated_at: expect.any(Date) }),
      });
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('promueve pending_email a email al confirmar el token de verificación', async () => {
      const usuario = crearUsuario({
        email: 'viejo@example.com',
        pending_email: 'nuevo@example.com',
        email_verificado_at: new Date(),
      });
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 11,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 3600000),
      });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      prisma.usuarios.findFirst.mockResolvedValue(null);
      req.body = { token: 'token-cambio-email' };

      await AuthController.verificarEmail(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({
          email: 'nuevo@example.com',
          pending_email: null,
          email_verificado_at: expect.any(Date),
          updated_at: expect.any(Date),
        }),
      });
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('cambiarEmail guarda en pending_email sin sobrescribir email ni borrar email_verificado_at', async () => {
      const fechaOriginal = new Date('2026-01-01T00:00:00Z');
      const usuario = crearUsuario({ email: 'ana@example.com', email_verificado_at: fechaOriginal });
      req.usuario = usuario;
      req.body = { password: 'correcta', email: 'nueva@example.com' };
      prisma.usuarios.findUnique
        .mockResolvedValueOnce(usuario)
        .mockResolvedValueOnce(null);

      await AuthController.cambiarEmail(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({ pending_email: 'nueva@example.com', updated_at: expect.any(Date) }),
      });
      expect(usuario.email).toBe('ana@example.com');
      expect(usuario.email_verificado_at).toBe(fechaOriginal);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'success',
        data: { requiere_verificacion: true, pending_email: 'nueva@example.com' },
      }));
    });

    test('reenviar verificación responde igual aunque el correo no exista', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(null);
      req.body = { email: 'nadie@example.com' };

      await AuthController.reenviarVerificacion(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'success',
        data: {},
      }));
      expect(prisma.tokens_auth.create).not.toHaveBeenCalled();
    });
  });

  describe('recuperación de contraseña', () => {
    test('solicitar recuperación responde genérico para correos inexistentes', async () => {
      prisma.usuarios.findUnique.mockResolvedValue(null);
      req.body = { email: 'nadie@example.com' };

      await AuthController.solicitarRecuperacion(req, res);

      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
        status: 'success',
        data: {},
      }));
    });

    test('restablece la contraseña, consume el token atómicamente y revoca sesiones', async () => {
      const usuario = crearUsuario();
      const registro = {
        id_token: 20,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 600000),
      };
      prisma.tokens_auth.findFirst.mockResolvedValue(registro);
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      bcrypt.compare.mockResolvedValueOnce(false);
      req.body = { token: 'token-reset', password: 'nueva frase segura' };

      await AuthController.restablecerPassword(req, res);

      expect(bcrypt.hash).toHaveBeenCalledWith('nueva frase segura', 12);
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({
          password: '$2a$12$hashedpassword',
          failed_login_attempts: 0,
          locked_until: null,
          updated_at: expect.any(Date),
        }),
      });
      expect(SessionService.revocarTodasLasSesiones).toHaveBeenCalledWith(1, 'password_restablecida');
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('rechaza restablecimiento de contraseña si el usuario está inactivo', async () => {
      const usuarioInactivo = crearUsuario({ activo: false });
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 21,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 600000),
      });
      prisma.usuarios.findUnique.mockResolvedValue(usuarioInactivo);
      req.body = { token: 'token-reset', password: 'nueva frase segura' };

      await AuthController.restablecerPassword(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'TOKEN_INVALIDO' }));
      expect(prisma.usuarios.update).not.toHaveBeenCalled();
    });

    test('rechaza token ya consumido concurrentemente en restablecerPassword', async () => {
      const usuario = crearUsuario();
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 22,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 600000),
      });
      prisma.tokens_auth.updateMany.mockResolvedValueOnce({ count: 0 });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      bcrypt.compare.mockResolvedValueOnce(false);
      req.body = { token: 'token-reset', password: 'nueva frase segura' };

      await AuthController.restablecerPassword(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'TOKEN_INVALIDO' }));
      expect(prisma.usuarios.update).not.toHaveBeenCalled();
    });
  });

  describe('MFA', () => {
    test('rechaza un token de MFA inválido', async () => {
      jwt.verify.mockImplementation(() => { throw new Error('jwt expired'); });
      req.body = { mfa_token: 'vencido', code: '123456' };

      await AuthController.verificarMfa(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'MFA_TOKEN_INVALIDO' }));
    });

    test('valida el código TOTP, consume el jti en transacción y emite la sesión', async () => {
      const secreto = TotpService.generarSecreto();
      const usuario = crearUsuario({ mfa_enabled: true, mfa_secret: secreto });
      jwt.verify.mockReturnValue({ id: 1, scope: 'mfa', jti: 'jti-mfa-1' });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 30,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 300000),
      });
      req.body = { mfa_token: 'valido', code: TotpService.codigoActual(secreto) };

      await AuthController.verificarMfa(req, res);

      expect(prisma.tokens_auth.updateMany).toHaveBeenCalledWith({
        where: { id_token: 30, usado_at: null },
        data: { usado_at: expect.any(Date) },
      });
      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({
          mfa_last_step: expect.any(Number),
          failed_login_attempts: 0,
          locked_until: null,
          updated_at: expect.any(Date),
        }),
      });
      expect(SessionService.crearSesion).toHaveBeenCalled();
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('acepta un código de recuperación y lo consume atómicamente', async () => {
      const { codigos, hashes } = TotpService.generarCodigosRecuperacion(2);
      const usuario = crearUsuario({
        mfa_enabled: true,
        mfa_secret: TotpService.generarSecreto(),
        mfa_recovery_codes: hashes,
      });
      jwt.verify.mockReturnValue({ id: 1, scope: 'mfa', jti: 'jti-mfa-2' });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 31,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 300000),
      });
      req.body = { mfa_token: 'valido', code: codigos[0] };

      await AuthController.verificarMfa(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({
          mfa_recovery_codes: [hashes[1]],
          updated_at: expect.any(Date),
        }),
      });
      expect(SessionService.crearSesion).toHaveBeenCalled();
    });

    test('rechaza MFA cuando la cuenta está bloqueada (429)', async () => {
      const usuario = crearUsuario({
        mfa_enabled: true,
        mfa_secret: TotpService.generarSecreto(),
        locked_until: new Date(Date.now() + 10 * 60 * 1000),
      });
      jwt.verify.mockReturnValue({ id: 1, scope: 'mfa', jti: 'jti-mfa-3' });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      req.body = { mfa_token: 'valido', code: '123456' };

      await AuthController.verificarMfa(req, res);

      expect(res.status).toHaveBeenCalledWith(429);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CUENTA_BLOQUEADA' }));
    });

    test('registra intento fallido al ingresar código MFA inválido', async () => {
      const usuario = crearUsuario({
        mfa_enabled: true,
        mfa_secret: TotpService.generarSecreto(),
        failed_login_attempts: 0,
      });
      jwt.verify.mockReturnValue({ id: 1, scope: 'mfa', jti: 'jti-mfa-4' });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      prisma.tokens_auth.findFirst.mockResolvedValue({
        id_token: 32,
        id_usuario: 1,
        expira_at: new Date(Date.now() + 300000),
      });
      req.body = { mfa_token: 'valido', code: '000000' };

      await AuthController.verificarMfa(req, res);

      expect(prisma.usuarios.update).toHaveBeenCalledWith({
        where: { id_usuario: 1 },
        data: expect.objectContaining({ failed_login_attempts: 1, updated_at: expect.any(Date) }),
      });
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'MFA_INVALIDO' }));
    });

    test('rechaza reutilización de mfa_token ya consumido', async () => {
      const secreto = TotpService.generarSecreto();
      const usuario = crearUsuario({ mfa_enabled: true, mfa_secret: secreto });
      jwt.verify.mockReturnValue({ id: 1, scope: 'mfa', jti: 'jti-ya-usado' });
      prisma.usuarios.findUnique.mockResolvedValue(usuario);
      prisma.tokens_auth.findFirst.mockResolvedValue(null);
      req.body = { mfa_token: 'reusado', code: TotpService.codigoActual(secreto) };

      await AuthController.verificarMfa(req, res);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'MFA_TOKEN_INVALIDO' }));
      expect(SessionService.crearSesion).not.toHaveBeenCalled();
    });
  });

  describe('sesiones', () => {
    test('logout revoca la sesión actual y limpia cookies', async () => {
      req.usuario = crearUsuario();
      req.sesion = { id_sesion: 'sesion-1' };

      await AuthController.logout(req, res);

      expect(SessionService.revocarSesion).toHaveBeenCalledWith(req.sesion, 'logout');
      expect(SessionService.limpiarCookies).toHaveBeenCalledWith(res);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ status: 'success' }));
    });

    test('logout-todos revoca todas las sesiones del usuario', async () => {
      req.usuario = crearUsuario();

      await AuthController.logoutTodos(req, res);

      expect(SessionService.revocarTodasLasSesiones).toHaveBeenCalledWith(1, 'logout_global');
      expect(SessionService.limpiarCookies).toHaveBeenCalledWith(res);
    });

    test('lista sesiones activas y marca la actual', async () => {
      req.usuario = crearUsuario();
      req.sesionId = 'sesion-1';
      prisma.sesiones.findMany.mockResolvedValue([
        {
          id_sesion: 'sesion-1',
          creada_at: new Date(),
          expira_at: new Date(Date.now() + 3600000),
          ultima_actividad_at: new Date(),
          ip: '127.0.0.1',
          user_agent: 'jest',
        },
      ]);

      await AuthController.listarSesiones(req, res);

      const cuerpo = res.json.mock.calls[0][0];
      expect(cuerpo.data[0]).toMatchObject({ id: 'sesion-1', actual: true });
    });

    test('revocarSesionPorId rechaza IDs no UUID con 404 sin consultar PostgreSQL', async () => {
      req.usuario = crearUsuario();
      req.params = { id: 'no-es-uuid' };

      await AuthController.revocarSesionPorId(req, res);

      expect(prisma.sesiones.findFirst).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(404);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_ENCONTRADA' }));
    });

    test('lista eventos de autenticación del usuario', async () => {
      req.usuario = crearUsuario();
      req.query = { limit: '5' };
      prisma.auth_eventos.findMany.mockResolvedValue([{ id_evento: 1n, tipo: 'login_exitoso' }]);

      await AuthController.eventos(req, res);

      expect(prisma.auth_eventos.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 5 }));
      expect(res.json).toHaveBeenCalledWith({
        status: 'success',
        data: [{ id_evento: 1, tipo: 'login_exitoso' }],
      });
    });
  });
});
