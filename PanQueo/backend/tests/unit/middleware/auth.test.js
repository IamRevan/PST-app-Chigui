process.env.JWT_SECRET = process.env.JWT_SECRET || 'test_jwt_secret';

const jwt = require('jsonwebtoken');
const { hashToken } = require('../../../src/services/TokenService');

const mockPrisma = {
  usuarios: {
    findUnique: jest.fn(),
  },
  sesiones: {
    findUnique: jest.fn(),
    update: jest.fn().mockResolvedValue(undefined),
  },
};

jest.mock('../../../src/config/prisma', () => ({
  __esModule: true,
  default: mockPrisma,
}));

const prisma = require('../../../src/config/prisma').default;
const config = require('../../../src/config/config');
const { authenticate, authorize } = require('../../../src/middleware/auth');

const crearRes = () => ({
  status: jest.fn().mockReturnThis(),
  json: jest.fn().mockReturnThis(),
});

const firmarSesion = (payload = {}) => jwt.sign(
  { id: 1, rol: 'admin', jti: '11111111-1111-4111-8111-111111111111', scope: 'session', ...payload },
  config.jwt.secret,
  { expiresIn: '1h' }
);

describe('middleware/auth', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    prisma.sesiones.update.mockResolvedValue(undefined);
  });

  describe('authenticate', () => {
    test('rechaza peticiones sin token con 401', async () => {
      const req = { headers: {}, cookies: {}, method: 'GET', get: () => undefined };
      const res = crearRes();
      const next = jest.fn();

      await authenticate(req, res, next);

      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_AUTENTICADO' }));
      expect(next).not.toHaveBeenCalled();
    });

    test('autentica correctamente con Bearer cuando sesión y usuario están activos', async () => {
      const token = firmarSesion();
      const sesion = {
        id_sesion: '11111111-1111-4111-8111-111111111111',
        csrf_hash: hashToken('csrf-ok'),
        revocada_at: null,
        expira_at: new Date(Date.now() + 3600000),
        ultima_actividad_at: new Date(),
      };
      const usuario = { id_usuario: 1, rol: 'admin', activo: true };
      prisma.sesiones.findUnique.mockResolvedValue(sesion);
      prisma.usuarios.findUnique.mockResolvedValue(usuario);

      const req = {
        headers: { authorization: `Bearer ${token}` },
        cookies: {},
        method: 'POST',
        get: () => undefined,
      };
      const res = crearRes();
      const next = jest.fn();

      await authenticate(req, res, next);

      expect(next).toHaveBeenCalled();
      expect(req.usuario).toBe(usuario);
      expect(req.authVia).toBe('bearer');
    });

    test('exige X-CSRF-Token válido con comparación en tiempo constante en mutaciones por cookie', async () => {
      const token = firmarSesion();
      const csrfToken = 'csrf-secreto-123';
      const sesion = {
        id_sesion: '11111111-1111-4111-8111-111111111111',
        csrf_hash: hashToken(csrfToken),
        revocada_at: null,
        expira_at: new Date(Date.now() + 3600000),
        ultima_actividad_at: new Date(),
      };
      const usuario = { id_usuario: 1, rol: 'admin', activo: true };
      prisma.sesiones.findUnique.mockResolvedValue(sesion);
      prisma.usuarios.findUnique.mockResolvedValue(usuario);

      // Sin CSRF o CSRF incorrecto -> 403
      const reqMal = {
        headers: {},
        cookies: { [config.auth.sessionCookieName]: token },
        method: 'POST',
        get: (h) => (h.toLowerCase() === 'x-csrf-token' ? 'csrf-invalido' : undefined),
      };
      const resMal = crearRes();
      const nextMal = jest.fn();

      await authenticate(reqMal, resMal, nextMal);

      expect(resMal.status).toHaveBeenCalledWith(403);
      expect(resMal.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'CSRF_INVALIDO' }));
      expect(nextMal).not.toHaveBeenCalled();

      // Con CSRF válido -> next()
      const reqOk = {
        headers: {},
        cookies: { [config.auth.sessionCookieName]: token },
        method: 'POST',
        get: (h) => (h.toLowerCase() === 'x-csrf-token' ? csrfToken : undefined),
      };
      const resOk = crearRes();
      const nextOk = jest.fn();

      await authenticate(reqOk, resOk, nextOk);

      expect(nextOk).toHaveBeenCalled();
      expect(reqOk.authVia).toBe('cookie');
    });

    test('rechaza sesiones revocadas o usuarios desactivados con 401', async () => {
      const token = firmarSesion();
      prisma.sesiones.findUnique.mockResolvedValue({
        id_sesion: '11111111-1111-4111-8111-111111111111',
        revocada_at: new Date(),
        expira_at: new Date(Date.now() + 3600000),
      });

      const req = { headers: { authorization: `Bearer ${token}` }, cookies: {}, method: 'GET', get: () => undefined };
      const res = crearRes();
      const next = jest.fn();

      await authenticate(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'SESION_REVOCADA' }));

      // Sesión activa pero usuario inactivo
      prisma.sesiones.findUnique.mockResolvedValue({
        id_sesion: '11111111-1111-4111-8111-111111111111',
        revocada_at: null,
        expira_at: new Date(Date.now() + 3600000),
        ultima_actividad_at: new Date(),
      });
      prisma.usuarios.findUnique.mockResolvedValue({ id_usuario: 1, rol: 'vendedor', activo: false });

      const resInactivo = crearRes();
      await authenticate(req, resInactivo, next);
      expect(resInactivo.status).toHaveBeenCalledWith(401);
      expect(resInactivo.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'USUARIO_INVALIDO' }));
      expect(next).not.toHaveBeenCalled();
    });
  });

  describe('authorize', () => {
    test('permite solo roles autorizados y rechaza el resto con 403', () => {
      const middleware = authorize('admin', 'desarrollador');
      const next = jest.fn();

      const resDenegado = crearRes();
      middleware({ usuario: { rol: 'vendedor' } }, resDenegado, next);
      expect(resDenegado.status).toHaveBeenCalledWith(403);
      expect(resDenegado.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'NO_AUTORIZADO' }));
      expect(next).not.toHaveBeenCalled();

      const resPermitido = crearRes();
      middleware({ usuario: { rol: 'admin' } }, resPermitido, next);
      expect(next).toHaveBeenCalledTimes(1);
    });
  });
});
