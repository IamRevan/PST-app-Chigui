jest.mock('dotenv', () => ({ config: jest.fn() }));

describe('middleware/security, AuditService.ipDe y SessionService.limpiarCookies', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv, JWT_SECRET: 'test_jwt_secret' };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('requireHttps ignora X-Forwarded-Proto falsificado y confía solo en req.secure', () => {
    process.env.AUTH_ENFORCE_HTTPS = 'true';
    const { requireHttps } = require('../../../src/middleware/security');

    const reqSpoof = {
      secure: false,
      get: (header) => (header.toLowerCase() === 'x-forwarded-proto' ? 'https' : undefined),
    };
    const res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
    const next = jest.fn();

    requireHttps(reqSpoof, res, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'HTTPS_REQUERIDO' }));
    expect(next).not.toHaveBeenCalled();

    const reqSecure = { secure: true, get: () => undefined };
    requireHttps(reqSecure, res, next);
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('requireHttps deja pasar HTTP cuando enforceHttps está desactivado', () => {
    process.env.AUTH_ENFORCE_HTTPS = 'false';
    const { requireHttps } = require('../../../src/middleware/security');

    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();

    requireHttps({ secure: false, get: () => undefined }, res, next);

    expect(next).toHaveBeenCalledTimes(1);
    expect(res.status).not.toHaveBeenCalled();
  });

  test('limitePositivo aplica fallback seguro ante valores inválidos, cero o negativos', () => {
    const { limitePositivo } = require('../../../src/middleware/security');

    expect(limitePositivo('abc', 10)).toBe(10);
    expect(limitePositivo('', 10)).toBe(10);
    expect(limitePositivo(undefined, 5)).toBe(5);
    expect(limitePositivo('0', 10)).toBe(10);
    expect(limitePositivo('-3', 10)).toBe(10);
    expect(limitePositivo('25', 10)).toBe(25);
  });

  test('AuditService.ipDe usa req.ip y no confía en X-Forwarded-For crudo', () => {
    const { ipDe } = require('../../../src/services/AuditService');

    const req = {
      ip: '198.51.100.20',
      headers: { 'x-forwarded-for': '1.2.3.4, 5.6.7.8' },
      socket: { remoteAddress: '127.0.0.1' },
    };

    expect(ipDe(req)).toBe('198.51.100.20');
  });

  test('SessionService.limpiarCookies envía atributos completos consistentes con la emisión', () => {
    process.env.AUTH_COOKIE_SECURE = 'true';
    process.env.AUTH_COOKIE_SAMESITE = 'none';
    const SessionService = require('../../../src/services/SessionService');
    const config = require('../../../src/config/config');

    const res = { clearCookie: jest.fn() };
    SessionService.limpiarCookies(res);

    expect(res.clearCookie).toHaveBeenCalledWith(config.auth.sessionCookieName, {
      httpOnly: true,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
    expect(res.clearCookie).toHaveBeenCalledWith(config.auth.csrfCookieName, {
      httpOnly: false,
      secure: true,
      sameSite: 'none',
      path: '/',
    });
  });

  test('routes/finanzas protege POST /tasas y POST /tasas/sincronizar con authorize(admin, desarrollador)', () => {
    const router = require('../../../src/routes/finanzas');

    const middlewaresDe = (path, method) => {
      const layer = router.stack.find((l) => l.route?.path === path && l.route.methods[method]);
      return layer ? layer.route.stack.map((s) => s.handle) : [];
    };

    // GET solo tiene authenticate + handler (2 middlewares)
    expect(middlewaresDe('/tasas/actual', 'get')).toHaveLength(2);
    expect(middlewaresDe('/tasas', 'get')).toHaveLength(2);

    // POST tiene authenticate + authorize + handler (3 middlewares)
    const postTasas = middlewaresDe('/tasas', 'post');
    const postSync = middlewaresDe('/tasas/sincronizar', 'post');
    expect(postTasas).toHaveLength(3);
    expect(postSync).toHaveLength(3);

    // El segundo middleware (authorize) rechaza vendedor con 403 y permite admin
    const resDenegado = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const next = jest.fn();
    postTasas[1]({ usuario: { rol: 'vendedor' } }, resDenegado, next);
    expect(resDenegado.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();

    postTasas[1]({ usuario: { rol: 'admin' } }, resDenegado, next);
    expect(next).toHaveBeenCalledTimes(1);
  });
});
