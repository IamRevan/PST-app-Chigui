import { test, expect, type Page } from '@playwright/test';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:3000';
const LEGACY_WEB_URL = process.env.E2E_LEGACY_WEB_URL || 'http://localhost:5500';
const REACT_WEB_URL = process.env.E2E_REACT_WEB_URL || 'http://localhost:5174';

const ADMIN_EMAIL = process.env.E2E_EMAIL || 'admin@panqueo.com';
const ADMIN_PASSWORD = process.env.E2E_PASSWORD || 'admin123';

function attachErrorCollectors(page: Page) {
  const pageErrors: string[] = [];
  const serverErrors: { url: string; status: number }[] = [];

  page.on('pageerror', (err) => {
    pageErrors.push(err.message || String(err));
  });

  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push({ url: res.url(), status: res.status() });
    }
  });

  return {
    assertClean: () => {
      expect(pageErrors, `JS pageerrors encontrados: ${pageErrors.join(' | ')}`).toEqual([]);
      expect(
        serverErrors,
        `Respuestas HTTP >= 500 encontradas: ${JSON.stringify(serverErrors)}`
      ).toEqual([]);
    },
  };
}

test.describe('PanQueo E2E Suite (Chromium Real)', () => {
  test('Swagger UI (/api/docs) y especificación OpenAPI (/api/docs.json)', async ({ page, request }) => {
    const collector = attachErrorCollectors(page);

    // 1. Verificar /api/docs.json devuelve OpenAPI 3.0.3 con rutas reales
    const specRes = await request.get(`${API_BASE}/api/docs.json`);
    expect(specRes.status()).toBe(200);
    const spec = await specRes.json();
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.info?.title).toContain('PanQueo');
    expect(spec.paths).toBeTruthy();
    expect(Object.keys(spec.paths)).toContain('/auth/login');
    expect(Object.keys(spec.paths)).toContain('/pedidos');
    expect(Object.keys(spec.paths)).toContain('/inventario/ingredientes');
    expect(Object.keys(spec.paths)).toContain('/clientes');

    // 2. Verificar /api/docs renderiza Swagger UI con el título de la API
    await page.goto(`${API_BASE}/api/docs`, { waitUntil: 'networkidle' });
    await expect(page.locator('#swagger-ui')).toBeVisible();
    await expect(page.locator('.swagger-ui .info .title')).toContainText('PanQueo');
    await expect(page.locator('.swagger-ui .opblock').first()).toBeVisible();

    collector.assertClean();
  });

  test('Web Legacy (:5500) — Login, Dashboard KPIs, módulos, campana de alertas y modo oscuro', async ({ page }) => {
    const collector = attachErrorCollectors(page);

    await page.goto(LEGACY_WEB_URL, { waitUntil: 'domcontentloaded' });

    // Si aparece el splash screen, clic para avanzar o esperar transición
    const splash = page.locator('#splash-screen');
    if (await splash.isVisible().catch(() => false)) {
      await splash.click().catch(() => {});
    }

    // Esperar formulario de login o app principal si hubiera sesión
    const loginForm = page.locator('#login-form');
    await expect(loginForm).toBeVisible({ timeout: 15_000 });

    await page.locator('#login-email').fill(ADMIN_EMAIL);
    await page.locator('#login-password').fill(ADMIN_PASSWORD);
    await page.locator('#login-form button.btn-primary').click();

    // Dashboard visible con KPIs cargados
    await expect(page.locator('#main-app')).not.toHaveClass(/hidden/, { timeout: 15_000 });
    await expect(page.locator('#tab-dashboard')).toHaveClass(/active/);
    await expect(page.locator('#kpi-pedidos')).not.toHaveText('…', { timeout: 15_000 });
    await expect(page.locator('#kpi-stock')).toBeVisible();
    await expect(page.locator('#kpi-porcobrar')).toBeVisible();
    await expect(page.locator('#kpi-entrega')).toBeVisible();

    // Navegar a Inventario
    await page.locator('#pq-sidebar button[data-tab="inventory"]').click();
    await expect(page.locator('#tab-inventory')).toHaveClass(/active/);
    await expect(page.locator('#inventory-list')).toBeVisible();

    // Navegar a Pedidos
    await page.locator('#pq-sidebar button[data-tab="orders"]').click();
    await expect(page.locator('#tab-orders')).toHaveClass(/active/);
    await expect(page.locator('#orders-list')).toBeVisible();

    // Navegar a Clientes
    await page.locator('#pq-sidebar button[data-tab="clients"]').click();
    await expect(page.locator('#tab-clients')).toHaveClass(/active/);
    await expect(page.locator('#clients-list')).toBeVisible();

    // Campana de Alertas -> #tab-notificaciones
    await page.locator('#pq-topbar-notifs-btn').click();
    await expect(page.locator('#tab-notificaciones')).toHaveClass(/active/);
    await expect(page.locator('#notificaciones-page-body')).toBeVisible();

    // Toggle modo oscuro (html.dark)
    const html = page.locator('html');
    const hadDarkInitially = await html.evaluate((el) => el.classList.contains('dark'));
    await page.locator('#theme-toggle').click();
    if (hadDarkInitially) {
      await expect(html).not.toHaveClass(/\bdark\b/);
    } else {
      await expect(html).toHaveClass(/\bdark\b/);
    }
    // Restaurar tema claro si se activó oscuro
    if (!hadDarkInitially) {
      await page.locator('#theme-toggle').click();
      await expect(html).not.toHaveClass(/\bdark\b/);
    }

    collector.assertClean();
  });

  test('Web React + Vite (:5174) — Login, Dashboard KPIs + Recharts SVG, módulos, drawer/modal y modo oscuro', async ({ page }) => {
    const collector = attachErrorCollectors(page);

    await page.goto(REACT_WEB_URL, { waitUntil: 'networkidle' });

    // Login real
    await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
    await page.locator('#login-email').fill(ADMIN_EMAIL);
    await page.locator('#login-password').fill(ADMIN_PASSWORD);
    await page.locator('button[type="submit"]').first().click();

    // Dashboard visible con KPIs y gráfico Recharts SVG
    await expect(page.locator('header h1')).toHaveText('Dashboard', { timeout: 15_000 });
    const kpiSection = page.locator('section[aria-label="Indicadores principales"]');
    await expect(kpiSection.getByText('Pedidos activos')).toBeVisible();
    await expect(kpiSection.getByText('Stock bajo')).toBeVisible();
    await expect(kpiSection.getByText('Por cobrar')).toBeVisible();
    await expect(kpiSection.getByText('Entrega hoy')).toBeVisible();
    await expect(page.locator('.recharts-wrapper svg').first()).toBeVisible({
      timeout: 15_000,
    });

    const sidebar = page.locator('aside nav[aria-label="Navegación principal"]');

    // Navegar por Inventario
    await sidebar.getByRole('button', { name: /Inventario y Lotes/i }).click();
    await expect(page.locator('header h1')).toHaveText('Inventario y Lotes');

    // Navegar por Pedidos y abrir un modal (Nuevo Pedido)
    await sidebar.getByRole('button', { name: /^Pedidos$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Pedidos');

    const newOrderBtn = page.getByRole('button', { name: /Nuevo Pedido/i }).first();
    await expect(newOrderBtn).toBeVisible();
    await newOrderBtn.click();
    const dialog = page.locator('[role="dialog"]').first();
    await expect(dialog).toBeVisible();
    await dialog.locator('button[aria-label="Cerrar modal"], button[aria-label="Cerrar panel"]').first().click();
    await expect(dialog).toBeHidden();

    // Navegar por Clientes
    await sidebar.getByRole('button', { name: /^Clientes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Clientes');

    // Navegar por Reportes
    await sidebar.getByRole('button', { name: /^Reportes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Reportes');

    // Navegar por Alertas desde la campana del TopBar
    await page.locator('[data-testid="alerts-bell"]').click();
    await expect(page.locator('header h1')).toHaveText('Centro de Alertas');

    // Probar toggle modo oscuro (html.dark)
    const html = page.locator('html');
    const hadDarkInitially = await html.evaluate((el) => el.classList.contains('dark'));
    const themeToggle = page.locator('[data-testid="theme-toggle"]');
    await expect(themeToggle).toBeVisible();
    await themeToggle.click();
    if (hadDarkInitially) {
      await expect(html).not.toHaveClass(/\bdark\b/);
    } else {
      await expect(html).toHaveClass(/\bdark\b/);
    }
    if (!hadDarkInitially) {
      await themeToggle.click();
      await expect(html).not.toHaveClass(/\bdark\b/);
    }

    collector.assertClean();
  });
});
