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

async function login(page: Page) {
  await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
  await page.locator('#login-email').fill(ADMIN_EMAIL);
  await page.locator('#login-password').fill(ADMIN_PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  await expect(page.locator('header h1')).toHaveText('Dashboard', { timeout: 15_000 });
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
    await login(page);

    // Dashboard visible con KPIs y gráfico Recharts SVG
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
    await sidebar.getByRole('link', { name: /^Pedidos$/i }).click();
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
    await sidebar.getByRole('link', { name: /Inventario y Lotes/i }).click();
    await expect(page.locator('header h1')).toHaveText('Inventario y Lotes');

    const viewLotsBtn = page.getByRole('button', { name: /Ver lotes/i }).first();
    await expect(viewLotsBtn).toBeVisible({ timeout: 15_000 });
    await viewLotsBtn.click();
    await closeActiveDialog(page);

    // 3. Clientes
    await sidebar.getByRole('link', { name: /^Clientes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Clientes');

    // 4. Productos
    await sidebar.getByRole('link', { name: /^Productos$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Productos');

    // 5. Compras (Listas de Compra)
    await sidebar.getByRole('link', { name: /Listas de Compra/i }).click();
    await expect(page.locator('header h1')).toHaveText('Listas de Compra');

    // 6. Reportes
    await sidebar.getByRole('link', { name: /^Reportes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Reportes');

    // 7. Calculadora
    await sidebar.getByRole('link', { name: /^Calculadora$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Calculadora de Precios');

    // 8. Alertas (/notificaciones) desde la campana del TopBar + comprobar ruta SPA /notificaciones
    await page.locator('[data-testid="alerts-bell"]').click();
    await expect(page.locator('header h1')).toHaveText('Centro de Alertas');

    // 9. Perfil y Tasa BCV + toggle Modo Oscuro (html.dark)
    await sidebar.getByRole('link', { name: /Perfil y Tasa BCV/i }).click();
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

  test('Routing real e historial (/pedidos, /inventario, /reportes) con reload y goBack', async ({
    page,
  }) => {
    const collector = attachErrorCollectors(page);

    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await login(page);

    const sidebar = page.locator('aside nav[aria-label="Navegación principal"]');
    const routes = [
      { link: /^Pedidos$/i, path: '/pedidos', title: 'Pedidos' },
      { link: /Inventario y Lotes/i, path: '/inventario', title: 'Inventario y Lotes' },
      { link: /^Reportes$/i, path: '/reportes', title: 'Reportes' },
    ];

    for (const r of routes) {
      await sidebar.getByRole('link', { name: r.link }).click();
      await expect(page).toHaveURL(new RegExp(`${r.path}$`));
      await expect(page.locator('header h1')).toHaveText(r.title);

      await page.reload({ waitUntil: 'networkidle' });
      await expect(page).toHaveURL(new RegExp(`${r.path}$`));
      await expect(page.locator('header h1')).toHaveText(r.title);
    }

    // Historial del navegador: goBack regresa a /inventario y luego /pedidos
    await page.goBack();
    await expect(page).toHaveURL(/\/inventario$/);
    await expect(page.locator('header h1')).toHaveText('Inventario y Lotes');

    await page.goBack();
    await expect(page).toHaveURL(/\/pedidos$/);
    await expect(page.locator('header h1')).toHaveText('Pedidos');

    collector.assertClean();
  });

  test('Login UX: checkbox Recuérdame y flujo visual ¿Olvidaste tu contraseña?', async ({
    page,
  }) => {
    const collector = attachErrorCollectors(page);

    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });

    // Checkbox Recuérdame visible y operable
    const rememberCheckbox = page.locator('#login-remember');
    await expect(rememberCheckbox).toBeVisible();
    const initialChecked = await rememberCheckbox.isChecked();
    await rememberCheckbox.click();
    expect(await rememberCheckbox.isChecked()).toBe(!initialChecked);
    await rememberCheckbox.click();
    expect(await rememberCheckbox.isChecked()).toBe(initialChecked);

    // Flujo visual: abrir solicitud -> ir a token/nueva contraseña -> volver al login
    await page.getByRole('button', { name: /¿Olvidaste tu contraseña\?/i }).click();
    await expect(page.locator('#recovery-email')).toBeVisible();
    await expect(
      page.getByRole('button', { name: /Enviar enlace de recuperación/i }),
    ).toBeVisible();

    await page.getByRole('button', { name: /Ya tengo un token/i }).click();
    await expect(page.locator('#reset-token')).toBeVisible();
    await expect(page.locator('#reset-password')).toBeVisible();
    await expect(page.locator('#reset-confirm')).toBeVisible();

    await page.getByRole('button', { name: /^Volver$/i }).click();
    await expect(page.locator('#login-email')).toBeVisible();

    collector.assertClean();
  });

  test('CRUD real de clientes con limpieza (crear, editar, eliminar)', async ({ page }) => {
    const collector = attachErrorCollectors(page);
    const suffix = Date.now().toString().slice(-6);
    const createdName = 'E2E Playwright Test';
    const editedFirstName = 'E2E Playwright Edit';
    const editedFullName = `${editedFirstName} Test`;
    const cedula = `V-99${suffix}`;

    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await login(page);

    await page.locator('aside nav[aria-label="Navegación principal"]').getByRole('link', { name: /^Clientes$/i }).click();
    await expect(page.locator('header h1')).toHaveText('Clientes');

    // Crear cliente temporal
    await page.getByRole('button', { name: /Nuevo Cliente/i }).click();
    const createModal = page.locator('[role="dialog"]').first();
    await expect(createModal).toBeVisible();
    await createModal.locator('#cli-nombre').fill('E2E Playwright');
    await createModal.locator('#cli-apellido').fill('Test');
    await createModal.locator('#cli-cedula').fill(cedula);
    await createModal.locator('#cli-telefono').fill('0414-0000000');
    await createModal.getByRole('button', { name: /Guardar Cliente/i }).click();
    await expect(createModal).toBeHidden({ timeout: 15_000 });

    // Filtrar y verificar que aparece en la lista
    const searchInput = page.getByLabel('Buscar clientes');
    await searchInput.fill(cedula);
    const clientCard = page.locator('.pq-card').filter({ hasText: cedula }).first();
    await expect(clientCard).toBeVisible({ timeout: 15_000 });
    await expect(clientCard).toContainText(createdName);

    // Editar cliente desde su Drawer
    await clientCard.getByRole('button', { name: /Historial/i }).click();
    const drawer = page.locator('[role="dialog"]').first();
    await expect(drawer).toBeVisible();
    await drawer.getByRole('button', { name: /Editar datos/i }).click();
    await drawer.getByLabel('Editar nombre').fill(editedFirstName);
    await drawer.getByRole('button', { name: /Guardar cambios/i }).click();
    await expect(drawer.getByRole('heading', { name: editedFullName })).toBeVisible({
      timeout: 15_000,
    });

    // Eliminar cliente para dejar la BD limpia
    await drawer.getByRole('button', { name: /^Eliminar$/i }).click();
    await drawer.getByRole('button', { name: /^Confirmar$/i }).click();
    await expect(drawer).toBeHidden({ timeout: 15_000 });

    await expect(page.locator('.pq-card').filter({ hasText: cedula })).toHaveCount(0);

    collector.assertClean();
  });

  test('Viewport móvil (390x844): navegación inferior, sin overflow horizontal y modo oscuro', async ({
    page,
  }) => {
    const collector = attachErrorCollectors(page);
    await page.setViewportSize({ width: 390, height: 844 });

    await page.goto(WEB_URL, { waitUntil: 'networkidle' });
    await login(page);

    const mobileNav = page.locator('nav[aria-label="Navegación móvil"]');
    await expect(mobileNav).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: /Inicio/i })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: /Pedidos/i })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: /Inventario/i })).toBeVisible();
    await expect(mobileNav.getByRole('link', { name: /Clientes/i })).toBeVisible();
    await expect(mobileNav.getByRole('button', { name: /Más/i })).toBeVisible();

    const checkNoOverflow = async (label: string) => {
      const { scrollWidth, clientWidth } = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        clientWidth: document.documentElement.clientWidth,
      }));
      expect(
        scrollWidth,
        `Overflow horizontal detectado en ${label}: scrollWidth=${scrollWidth} > clientWidth+2=${clientWidth + 2}`,
      ).toBeLessThanOrEqual(clientWidth + 2);
    };

    await checkNoOverflow('Dashboard');
    await mobileNav.getByRole('link', { name: /Pedidos/i }).click();
    await expect(page.locator('header h1')).toHaveText('Pedidos');
    await checkNoOverflow('/pedidos');

    await mobileNav.getByRole('link', { name: /Inventario/i }).click();
    await expect(page.locator('header h1')).toHaveText('Inventario y Lotes');
    await checkNoOverflow('/inventario');

    await mobileNav.getByRole('link', { name: /Clientes/i }).click();
    await expect(page.locator('header h1')).toHaveText('Clientes');
    await checkNoOverflow('/clientes');

    // Toggle modo oscuro (html.dark)
    const html = page.locator('html');
    const hadDarkInitially = await html.evaluate((el) => el.classList.contains('dark'));
    const themeToggle = page.locator('[data-testid="theme-toggle"]');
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
