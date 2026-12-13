// Aísla las pruebas del .env del desarrollador: dotenv no debe inyectar valores reales
jest.mock('dotenv', () => ({ config: jest.fn() }));

describe('Config module', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    jest.resetModules();
    process.env = { ...originalEnv };
  });

  afterAll(() => {
    process.env = originalEnv;
  });

  test('should throw an error when JWT_SECRET is missing or empty', () => {
    delete process.env.JWT_SECRET;
    expect(() => {
      require('../../../src/config/config');
    }).toThrow('JWT_SECRET environment variable is required');

    jest.resetModules();
    process.env.JWT_SECRET = '';
    expect(() => {
      require('../../../src/config/config');
    }).toThrow('JWT_SECRET environment variable is required');
  });

  test('should load config properly when JWT_SECRET is defined', () => {
    process.env.JWT_SECRET = 'test_secret_key_123';
    delete process.env.JWT_EXPIRES_IN;

    const config = require('../../../src/config/config');
    expect(config.jwt.secret).toBe('test_secret_key_123');
    expect(config.jwt.expiresIn).toBe('7d');
  });

  test('should parse TRUST_PROXY into boolean, integer hops, or IP/subnet string', () => {
    process.env.JWT_SECRET = 'test_secret_key_123';

    process.env.TRUST_PROXY = 'true';
    expect(require('../../../src/config/config').auth.trustProxy).toBe(true);

    jest.resetModules();
    process.env.TRUST_PROXY = 'false';
    expect(require('../../../src/config/config').auth.trustProxy).toBe(false);

    jest.resetModules();
    process.env.TRUST_PROXY = '1';
    expect(require('../../../src/config/config').auth.trustProxy).toBe(1);

    jest.resetModules();
    process.env.TRUST_PROXY = 'loopback';
    expect(require('../../../src/config/config').auth.trustProxy).toBe('loopback');
  });

  test('should allow AUTH_MFA_WINDOW=0', () => {
    process.env.JWT_SECRET = 'test_secret_key_123';
    process.env.AUTH_MFA_WINDOW = '0';

    const config = require('../../../src/config/config');
    expect(config.auth.mfaWindow).toBe(0);
  });

  test('should reject SameSite=none when cookieSecure is false', () => {
    process.env.JWT_SECRET = 'test_secret_key_123';
    process.env.NODE_ENV = 'development';
    process.env.AUTH_COOKIE_SAMESITE = 'none';
    process.env.AUTH_COOKIE_SECURE = 'false';

    expect(() => {
      require('../../../src/config/config');
    }).toThrow('AUTH_COOKIE_SAMESITE=none requiere AUTH_COOKIE_SECURE=true');
  });

  test('should allow SameSite=none when cookieSecure is true', () => {
    process.env.JWT_SECRET = 'test_secret_key_123';
    process.env.AUTH_COOKIE_SAMESITE = 'none';
    process.env.AUTH_COOKIE_SECURE = 'true';

    const config = require('../../../src/config/config');
    expect(config.auth.cookieSameSite).toBe('none');
    expect(config.auth.cookieSecure).toBe(true);
  });
});
