import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const parser = require('@babel/parser');

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const APP_ROOT = path.resolve(__dirname, '..');

function visitAst(node, visitor) {
  if (!node || typeof node !== 'object') return;
  visitor(node);
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (Array.isArray(value)) {
      for (const child of value) {
        if (child && typeof child.type === 'string') {
          visitAst(child, visitor);
        }
      }
    } else if (value && typeof value.type === 'string') {
      visitAst(value, visitor);
    }
  }
}

test('queryClient: configuración por defecto de TanStack Query y prefijos', async () => {
  const { QueryClient } = await import('@tanstack/react-query');
  const { queryClient, getQueryPrefix } = await import('../src/lib/queryClient.ts');

  assert.ok(queryClient instanceof QueryClient, 'queryClient debe ser instancia de QueryClient');

  const defaults = queryClient.getDefaultOptions();
  assert.equal(defaults.queries?.staleTime, 30_000);
  assert.equal(defaults.queries?.gcTime, 600_000);
  assert.equal(defaults.queries?.retry, 1);
  assert.equal(defaults.queries?.refetchOnWindowFocus, false);

  assert.equal(getQueryPrefix('/api/pedidos?limit=100'), 'pedidos');
  assert.equal(getQueryPrefix('/api/inventario/alertas'), 'inventario');
  assert.equal(getQueryPrefix('/api/reportes/produccion'), 'reportes');
});

test('queryClient: invalidatePanQueoQueries invalida solo queryKeys cuyo primer segmento coincide', async () => {
  const { queryClient, invalidatePanQueoQueries } = await import('../src/lib/queryClient.ts');

  queryClient.clear();
  queryClient.setQueryData(['pedidos', '/api/pedidos?limit=100', '@panqueo/cache_pedidos'], [{ id: 1 }]);
  queryClient.setQueryData(['inventario', '/api/inventario/alertas', '@panqueo/cache_alertas_full'], { totalAlertas: 0 });
  queryClient.setQueryData(['clientes', '/api/clientes?limit=100', '@panqueo/cache_clientes'], [{ id: 2 }]);
  queryClient.setQueryData(['reportes', '/api/reportes/mermas', '@panqueo/cache_rep_mermas'], { totalLotesVencidos: 0 });

  await invalidatePanQueoQueries(['pedidos', 'inventario']);

  const cache = queryClient.getQueryCache();
  const pedidosState = cache.find({ queryKey: ['pedidos', '/api/pedidos?limit=100', '@panqueo/cache_pedidos'] })?.state;
  const inventarioState = cache.find({ queryKey: ['inventario', '/api/inventario/alertas', '@panqueo/cache_alertas_full'] })?.state;
  const clientesState = cache.find({ queryKey: ['clientes', '/api/clientes?limit=100', '@panqueo/cache_clientes'] })?.state;
  const reportesState = cache.find({ queryKey: ['reportes', '/api/reportes/mermas', '@panqueo/cache_rep_mermas'] })?.state;

  assert.equal(pedidosState?.isInvalidated, true, 'La query de pedidos debe quedar invalidada');
  assert.equal(inventarioState?.isInvalidated, true, 'La query de inventario debe quedar invalidada');
  assert.equal(clientesState?.isInvalidated, false, 'La query de clientes no debe invalidarse');
  assert.equal(reportesState?.isInvalidated, false, 'La query de reportes no debe invalidarse');

  queryClient.clear();
});

test('App.tsx: envuelve la aplicación con <QueryClientProvider client={queryClient}>', () => {
  const appSource = fs.readFileSync(path.join(APP_ROOT, 'App.tsx'), 'utf8');
  const ast = parser.parse(appSource, { sourceType: 'module', plugins: ['jsx', 'typescript'] });

  let importsQueryClientProvider = false;
  let importsQueryClient = false;
  let hasProviderWithClientProp = false;

  for (const node of ast.program.body) {
    if (node.type === 'ImportDeclaration') {
      if (node.source.value === '@tanstack/react-query') {
        if (node.specifiers.some((s) => s.imported?.name === 'QueryClientProvider')) {
          importsQueryClientProvider = true;
        }
      }
      if (node.source.value === './src/lib/queryClient') {
        if (node.specifiers.some((s) => s.imported?.name === 'queryClient')) {
          importsQueryClient = true;
        }
      }
    }
  }

  visitAst(ast, (node) => {
    if (
      node.type === 'JSXOpeningElement' &&
      node.name?.type === 'JSXIdentifier' &&
      node.name.name === 'QueryClientProvider'
    ) {
      const hasClientAttr = node.attributes.some(
        (attr) =>
          attr.type === 'JSXAttribute' &&
          attr.name?.name === 'client' &&
          attr.value?.type === 'JSXExpressionContainer' &&
          attr.value.expression?.type === 'Identifier' &&
          attr.value.expression.name === 'queryClient',
      );
      if (hasClientAttr) hasProviderWithClientProp = true;
    }
  });

  assert.equal(importsQueryClientProvider, true, 'App.tsx debe importar QueryClientProvider');
  assert.equal(importsQueryClient, true, 'App.tsx debe importar queryClient');
  assert.equal(hasProviderWithClientProp, true, 'App.tsx debe renderizar <QueryClientProvider client={queryClient}>');
});

test('useData.ts: usa useQuery de @tanstack/react-query y preserva contrato y refetch estable', () => {
  const useDataSource = fs.readFileSync(
    path.join(APP_ROOT, 'src/lib/hooks/useData.ts'),
    'utf8',
  );
  const ast = parser.parse(useDataSource, { sourceType: 'module', plugins: ['jsx', 'typescript'] });

  let importsUseQuery = false;
  let callsUseQuery = false;
  let callsUseRef = false;
  let callsUseCallback = false;
  let returnsExpectedKeys = false;

  for (const node of ast.program.body) {
    if (node.type === 'ImportDeclaration' && node.source.value === '@tanstack/react-query') {
      if (node.specifiers.some((s) => s.imported?.name === 'useQuery')) {
        importsUseQuery = true;
      }
    }
  }

  visitAst(ast, (node) => {
    if (node.type === 'CallExpression' && node.callee?.type === 'Identifier') {
      if (node.callee.name === 'useQuery') callsUseQuery = true;
      if (node.callee.name === 'useRef') callsUseRef = true;
      if (node.callee.name === 'useCallback') callsUseCallback = true;
    }
    if (node.type === 'ReturnStatement' && node.argument?.type === 'ObjectExpression') {
      const keys = node.argument.properties
        .filter((p) => p.type === 'ObjectProperty' && !p.computed)
        .map((p) => p.key.name || p.key.value);
      if (['data', 'loading', 'error', 'isOffline', 'refetch'].every((k) => keys.includes(k))) {
        returnsExpectedKeys = true;
      }
    }
  });

  assert.equal(importsUseQuery, true, 'useData.ts debe importar useQuery');
  assert.equal(callsUseQuery, true, 'useData.ts debe invocar useQuery');
  assert.equal(callsUseRef, true, 'useData.ts debe usar useRef para estabilizar refetch y options');
  assert.equal(callsUseCallback, true, 'useData.ts debe usar useCallback con dependencias vacías para refetch');
  assert.equal(returnsExpectedKeys, true, 'useData.ts debe retornar { data, loading, error, isOffline, refetch }');
  assert.match(useDataSource, /isReportSummary/, 'useData.ts debe preservar detección de isReportSummary');
  assert.match(useDataSource, /getItem/, 'useData.ts debe preservar fallback offline con AsyncStorage getItem');
  assert.match(useDataSource, /setItem/, 'useData.ts debe preservar persistencia offline con AsyncStorage setItem');
});

test('usePedidos.ts y useInventario.ts: exponen mutaciones con invalidatePanQueoQueries', () => {
  for (const relPath of ['src/lib/hooks/usePedidos.ts', 'src/lib/hooks/useInventario.ts']) {
    const source = fs.readFileSync(path.join(APP_ROOT, relPath), 'utf8');
    const ast = parser.parse(source, { sourceType: 'module', plugins: ['jsx', 'typescript'] });

    let importsInvalidate = false;
    let callsInvalidate = false;
    let callsUseMutation = false;

    for (const node of ast.program.body) {
      if (node.type === 'ImportDeclaration') {
        if (node.specifiers.some((s) => s.imported?.name === 'invalidatePanQueoQueries')) {
          importsInvalidate = true;
        }
      }
    }

    visitAst(ast, (node) => {
      if (node.type === 'CallExpression' && node.callee?.type === 'Identifier') {
        if (node.callee.name === 'invalidatePanQueoQueries') callsInvalidate = true;
        if (node.callee.name === 'useMutation') callsUseMutation = true;
      }
    });

    assert.equal(importsInvalidate, true, `${relPath} debe importar invalidatePanQueoQueries`);
    assert.equal(callsInvalidate, true, `${relPath} debe invocar invalidatePanQueoQueries`);
    assert.equal(callsUseMutation, true, `${relPath} debe usar useMutation`);
  }
});
