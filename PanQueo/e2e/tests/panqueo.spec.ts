import { test, expect, type Page } from '@playwright/test';

const API_BASE = process.env.E2E_API_BASE || 'http://localhost:3000';
const WEB_URL = process.env.E2E_WEB_URL || 'http://localhost:5500';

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

async function closeActiveDialog(page: Page) {
  const dialog = page.locator('[role="dialog"]').first();
  await expect(dialog).toBeVisible();
  await dialog
    .locator('button[aria-label="Cerrar panel"], button[aria-label="Cerrar modal"]')
    .first()
    .click();
  await expect(dialog).toBeHidden();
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

  test('Web Oficial React+Vite (:5500) — Login, Dashboard KPIs+Recharts, Drawers/Modals, 10 módulos y Modo Oscuro', async ({
    page,
  }) => {
    const collector = attachErrorCollectors(page);

    // Verificar que :5500 sirve React+Vite oficial (no legacy) y soporta SPA fallback en /notificaciones
    const rootRes = await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    expect(rootRes?.status()).toBe(200);
    await expect(page.locator('#root')).toBeAttached();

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

    // 1. Pedidos: abrir Drawer detalle (si hay pedido activo) + modal Nuevo Pedido
    await sidebar.getByRole('button', { name: /^Pedidos$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Pedidos');

    const detailOrderBtn = page.getByRole('button', { name: /Ver Detalle y Pagos/i }).first();
    await expect(detailOrderBtn).toBeVisible({ timeout: 15_000 });
    await detailOrderBtn.click();
    await closeActiveDialog(page);

    const newOrderBtn = page.getByRole('button', { name: /Nuevo Pedido/i }).first();
    await expect(newOrderBtn).toBeVisible();
    await newOrderBtn.click();
    await closeActiveDialog(page);

    // 2. Inventario y Lotes: abrir Drawer de ingrediente ("Ver lotes")
    await sidebar.getByRole('button', { name: /Inventario y Lotes/i }).click();
    await expect(page.locator('header h1')).toHaveText('Inventario y Lotes');

    const viewLotsBtn = page.getByRole('button', { name: /Ver lotes/i }).first();
    await expect(viewLotsBtn).toBeVisible({ timeout: 15_000 });
    await viewLotsBtn.click();
    await closeActiveDialog(page);

    // 3. Clientes
    await sidebar.getByRole('button', { name: /^Clientes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Clientes');

    // 4. Productos
    await sidebar.getByRole('button', { name: /^Productos$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Productos');

    // 5. Compras (Listas de Compra)
    await sidebar.getByRole('button', { name: /Listas de Compra/i }).click();
    await expect(page.locator('header h1')).toHaveText('Listas de Compra');

    // 6. Reportes
    await sidebar.getByRole('button', { name: /^Reportes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Reportes');

    // 7. Calculadora
    await sidebar.getByRole('button', { name: /^Calculadora$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Calculadora de Precios');

    // 8. Alertas (/notificaciones) desde la campana del TopBar + comprobar ruta SPA /notificaciones
    await page.locator('[data-testid="alerts-bell"]').click();
    await expect(page.locator('header h1')).toHaveText('Centro de Alertas');

    // 9. Perfil y Tasa BCV + toggle Modo Oscuro (html.dark)
    await sidebar.getByRole('button', { name: /Perfil y Tasa BCV/i }).click();
    await expect(page.locator('header h1')).toHaveText('Perfil y Tasa BCV');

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

    // 10. Verificar SPA fallback HTTP 200 en /notificaciones
    const spaRes = await page.goto(`${WEB_URL}/notificaciones`, { waitUntil: 'networkidle' });
    expect(spaRes?.status()).toBe(200);
    await expect(page.locator('#root')).toBeAttached();

    collector.assertClean();
  });
});
