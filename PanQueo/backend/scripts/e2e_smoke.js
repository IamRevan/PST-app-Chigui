#!/usr/bin/env node
'use strict';

/**
 * Suite E2E Smoke contra servidores locales reales:
 *   - Web oficial (React + Vite dist): http://localhost:5500 (override: E2E_WEB_URL)
 *   - Backend API directo:             http://localhost:3000/api (override: E2E_API_URL)
 *
 * Usa únicamente fetch nativo de Node 20+ (cero dependencias externas).
 * Valida la entrega de web-app/dist en :5500 y el flujo completo
 * (cookie httpOnly pq_session + X-CSRF-Token) tanto contra :3000/api
 * como a través del proxy http://localhost:5500/api.
 */

const assert = require('node:assert/strict');

const WEB_URL = (process.env.E2E_WEB_URL || 'http://localhost:5500').replace(/\/+$/, '');
const API_URL = (process.env.E2E_API_URL || 'http://localhost:3000/api').replace(/\/+$/, '');
const E2E_EMAIL = process.env.E2E_EMAIL || 'admin@panqueo.com';
const E2E_PASSWORD = process.env.E2E_PASSWORD || process.env.ADMIN_PASSWORD || 'admin123';
const REQUEST_TIMEOUT_MS = 10000;

class CookieJar {
  constructor() {
    this.cookies = new Map();
    this.rawMeta = new Map();
  }

  ingest(response) {
    const setCookies = typeof response.headers.getSetCookie === 'function'
      ? response.headers.getSetCookie()
      : [];

    for (const raw of setCookies) {
      const parts = raw.split(';').map((p) => p.trim());
      const [nameVal, ...attrs] = parts;
      if (!nameVal) continue;
      const eqIdx = nameVal.indexOf('=');
      if (eqIdx <= 0) continue;

      const name = nameVal.slice(0, eqIdx).trim();
      const value = nameVal.slice(eqIdx + 1).trim();
      const attrLower = attrs.map((a) => a.toLowerCase());
      const httpOnly = attrLower.includes('httponly');
      const maxAgeAttr = attrLower.find((a) => a.startsWith('max-age='));
      const maxAge = maxAgeAttr ? Number(maxAgeAttr.split('=')[1]) : null;
      const expiresAttr = attrs.find((a) => a.toLowerCase().startsWith('expires='));
      const expired = (maxAge !== null && maxAge <= 0)
        || (expiresAttr ? new Date(expiresAttr.slice(8)).getTime() <= Date.now() : false);

      this.rawMeta.set(name, { value, httpOnly, maxAge, expired, raw });
      if (expired || value === '') {
        this.cookies.delete(name);
      } else {
        this.cookies.set(name, value);
      }
    }
  }

  get(name) {
    return this.cookies.get(name) || null;
  }

  meta(name) {
    return this.rawMeta.get(name) || null;
  }

  header() {
    return Array.from(this.cookies.entries())
      .map(([k, v]) => `${k}=${v}`)
      .join('; ');
  }
}

async function httpRequest(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { res, text, json };
}

const results = [];

async function check(name, fn) {
  const started = Date.now();
  try {
    const detail = await fn();
    const ms = Date.now() - started;
    results.push({ name, ok: true, ms, detail });
    console.log(`  [PASS] ${name} (${ms}ms)${detail ? ` - ${detail}` : ''}`);
  } catch (error) {
    const ms = Date.now() - started;
    results.push({ name, ok: false, ms, error: error.message });
    console.error(`  [FAIL] ${name} (${ms}ms) - ${error.message}`);
  }
}

async function runApiSuite(apiBase, targetLabel) {
  await check(`[${targetLabel}] GET /api/health responde 200 con PostgreSQL conectado`, async () => {
    const { res, json } = await httpRequest(`${apiBase}/health`);
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    assert.equal(json?.status, 'success', `Expected status=success, got ${JSON.stringify(json)}`);
    return json.message || 'ok';
  });

  await check(`[${targetLabel}] Control de acceso: GET /api/pedidos sin sesión devuelve 401`, async () => {
    const { res, json } = await httpRequest(`${apiBase}/pedidos`);
    assert.equal(res.status, 401, `Expected 401, got ${res.status}`);
    assert.equal(json?.status, 'error', `Expected error payload, got ${JSON.stringify(json)}`);
    return `code=${json?.code || '401'}`;
  });

  const jar = new CookieJar();
  let savedSessionCookie = null;

  const authedGet = async (path) => {
    const headers = {
      Origin: WEB_URL,
      Cookie: jar.header(),
    };
    return httpRequest(`${apiBase}${path}`, { method: 'GET', headers });
  };

  await check(`[${targetLabel}] Auth POST /api/auth/login emite cookie httpOnly pq_session y pq_csrf`, async () => {
    const { res, json } = await httpRequest(`${apiBase}/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: WEB_URL,
      },
      body: JSON.stringify({
        email: E2E_EMAIL,
        password: E2E_PASSWORD,
      }),
    });

    assert.equal(res.status, 200, `Login failed (${res.status}): ${JSON.stringify(json)}`);
    assert.equal(json?.status, 'success', `Expected status=success, got ${JSON.stringify(json)}`);

    jar.ingest(res);
    const sessionMeta = jar.meta('pq_session');
    const csrfMeta = jar.meta('pq_csrf');

    assert.ok(jar.get('pq_session'), 'Missing pq_session cookie');
    assert.equal(sessionMeta?.httpOnly, true, 'pq_session cookie must be HttpOnly');
    assert.ok(jar.get('pq_csrf'), 'Missing pq_csrf cookie');
    assert.equal(csrfMeta?.httpOnly, false, 'pq_csrf cookie must be readable by JS (not HttpOnly)');

    savedSessionCookie = `pq_session=${jar.get('pq_session')}`;
    return `usuario=${json?.data?.user?.email || json?.data?.usuario?.email || E2E_EMAIL}`;
  });

  await check(`[${targetLabel}] Auth GET /api/auth/perfil autenticado por cookie devuelve 200`, async () => {
    const { res, json } = await authedGet('/auth/perfil');
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    assert.equal(json?.status, 'success', `Expected status=success, got ${JSON.stringify(json)}`);
    const email = json?.data?.email || json?.data?.usuario?.email;
    assert.equal(email, E2E_EMAIL, `Expected perfil email=${E2E_EMAIL}, got ${email}`);
    return `rol=${json?.data?.rol || json?.data?.usuario?.rol || 'ok'}`;
  });

  const authenticatedGets = [
    { path: '/finanzas/tasas/actual', label: 'Finanzas GET /api/finanzas/tasas/actual' },
    { path: '/inventario/ingredientes', label: 'Inventario GET /api/inventario/ingredientes' },
    { path: '/inventario/alertas', label: 'Inventario GET /api/inventario/alertas' },
    { path: '/inventario/movimientos', label: 'Inventario GET /api/inventario/movimientos' },
    { path: '/recetas', label: 'Recetas GET /api/recetas' },
    { path: '/clientes', label: 'Clientes GET /api/clientes' },
    { path: '/pedidos', label: 'Pedidos GET /api/pedidos' },
    { path: '/reportes/cierre-caja', label: 'Reportes GET /api/reportes/cierre-caja' },
    { path: '/reportes/agenda-produccion', label: 'Reportes GET /api/reportes/agenda-produccion' },
  ];

  for (const ep of authenticatedGets) {
    await check(`[${targetLabel}] ${ep.label} devuelve 200`, async () => {
      const { res, json } = await authedGet(ep.path);
      assert.equal(res.status, 200, `Expected 200 for ${ep.path}, got ${res.status}: ${JSON.stringify(json)}`);
      assert.equal(json?.status, 'success', `Expected status=success for ${ep.path}, got ${JSON.stringify(json)}`);
      return '200 OK';
    });
  }

  await check(`[${targetLabel}] CSRF: POST /api/auth/logout sin X-CSRF-Token es rechazado con 403`, async () => {
    const { res, json } = await httpRequest(`${apiBase}/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: WEB_URL,
        Cookie: jar.header(),
      },
    });
    assert.equal(res.status, 403, `Expected 403 without CSRF token, got ${res.status}`);
    assert.equal(json?.code, 'CSRF_INVALIDO', `Expected code=CSRF_INVALIDO, got ${json?.code}`);
    return `code=${json.code}`;
  });

  await check(`[${targetLabel}] Auth POST /api/auth/logout con cookie + X-CSRF-Token cierra sesión`, async () => {
    const csrfToken = jar.get('pq_csrf');
    assert.ok(csrfToken, 'Missing pq_csrf token before logout');

    const { res, json } = await httpRequest(`${apiBase}/auth/logout`, {
      method: 'POST',
      headers: {
        Origin: WEB_URL,
        Cookie: jar.header(),
        'X-CSRF-Token': csrfToken,
      },
    });
    assert.equal(res.status, 200, `Expected 200 on logout, got ${res.status}: ${JSON.stringify(json)}`);
    assert.equal(json?.status, 'success', `Expected status=success, got ${JSON.stringify(json)}`);

    jar.ingest(res);
    assert.equal(jar.get('pq_session'), null, 'pq_session cookie should be cleared after logout');
    assert.equal(jar.get('pq_csrf'), null, 'pq_csrf cookie should be cleared after logout');
    return 'cookies limpiadas';
  });

  await check(`[${targetLabel}] Post-logout: cookie anterior ya no autentica GET /api/auth/perfil (401)`, async () => {
    assert.ok(savedSessionCookie, 'No session cookie captured');
    const { res, json } = await httpRequest(`${apiBase}/auth/perfil`, {
      method: 'GET',
      headers: {
        Origin: WEB_URL,
        Cookie: savedSessionCookie,
      },
    });
    assert.equal(res.status, 401, `Expected 401 with revoked session, got ${res.status}`);
    return `code=${json?.code || '401'}`;
  });
}

async function main() {
  console.log(`\nPanQueo E2E Smoke Suite`);
  console.log(`  Web: ${WEB_URL}`);
  console.log(`  API: ${API_URL}\n`);

  // ---------------------------------------------------------------------------
  // 1. Web React + Vite dist (:5500)
  // ---------------------------------------------------------------------------
  let jsAssetPath = '';
  let cssAssetPath = '';

  await check('Web GET /index.html responde 200 con Cache-Control: no-store, #root y assets Vite', async () => {
    const { res, text } = await httpRequest(`${WEB_URL}/index.html`);
    assert.equal(res.status, 200, `Expected 200, got ${res.status}`);
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    assert.ok(cacheControl.includes('no-store'), `Expected Cache-Control: no-store, got "${cacheControl}"`);
    assert.ok(text.includes('<div id="root"'), 'Missing <div id="root" in index.html');

    const jsMatch = text.match(/(\/assets\/[^"'\s]+\.js)/);
    const cssMatch = text.match(/(\/assets\/[^"'\s]+\.css)/);
    assert.ok(jsMatch?.[1], 'Missing /assets/*.js reference in index.html');
    assert.ok(cssMatch?.[1], 'Missing /assets/*.css reference in index.html');
    jsAssetPath = jsMatch[1];
    cssAssetPath = cssMatch[1];
    return `${jsAssetPath} & ${cssAssetPath}`;
  });

  await check('Web GET /assets/*.css responde 200 con caché immutable', async () => {
    assert.ok(cssAssetPath, 'No CSS asset path extracted from index.html');
    const { res, text } = await httpRequest(`${WEB_URL}${cssAssetPath}`);
    assert.equal(res.status, 200, `Expected 200 for ${cssAssetPath}, got ${res.status}`);
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    assert.ok(cacheControl.includes('immutable'), `Expected immutable Cache-Control, got "${cacheControl}"`);
    assert.ok(text.length > 100, 'CSS bundle unexpectedly empty');
    return `${text.length} bytes`;
  });

  await check('Web GET /assets/*.js responde 200 con caché immutable', async () => {
    assert.ok(jsAssetPath, 'No JS asset path extracted from index.html');
    const { res, text } = await httpRequest(`${WEB_URL}${jsAssetPath}`);
    assert.equal(res.status, 200, `Expected 200 for ${jsAssetPath}, got ${res.status}`);
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    assert.ok(cacheControl.includes('immutable'), `Expected immutable Cache-Control, got "${cacheControl}"`);
    assert.ok(text.length > 1000, 'JS bundle unexpectedly empty');
    return `${text.length} bytes`;
  });

  await check('Web SPA fallback (/pedidos) devuelve 200 index.html con Cache-Control: no-store', async () => {
    const { res, text } = await httpRequest(`${WEB_URL}/pedidos`);
    assert.equal(res.status, 200, `Expected 200 on SPA fallback, got ${res.status}`);
    const cacheControl = (res.headers.get('cache-control') || '').toLowerCase();
    assert.ok(cacheControl.includes('no-store'), `Expected Cache-Control: no-store, got "${cacheControl}"`);
    assert.ok(text.includes('<div id="root"'), 'Expected index.html fallback containing <div id="root"');
    return 'SPA fallback OK';
  });

  // ---------------------------------------------------------------------------
  // 2. Backend API directo (:3000/api)
  // ---------------------------------------------------------------------------
  await runApiSuite(API_URL, 'directo :3000');

  // ---------------------------------------------------------------------------
  // 3. Backend API vía proxy (:5500/api)
  // ---------------------------------------------------------------------------
  await runApiSuite(`${WEB_URL}/api`, 'proxy :5500');

  // ---------------------------------------------------------------------------
  // Resumen
  // ---------------------------------------------------------------------------
  const passed = results.filter((r) => r.ok).length;
  const total = results.length;
  console.log(`\nResultado E2E: ${passed}/${total} checks pasaron.`);

  if (passed !== total) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('\nError fatal en e2e_smoke.js:', err);
  process.exitCode = 1;
});
