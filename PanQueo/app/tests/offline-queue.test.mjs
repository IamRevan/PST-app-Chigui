import test from 'node:test';
import assert from 'node:assert/strict';
import {
  OFFLINE_QUEUE_STORAGE_KEY,
  createOfflineQueue,
  isNetworkOfflineError,
  getInvalidationPrefixesForType,
} from '../src/lib/offlineQueueCore.ts';

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    async getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    async setItem(key, value) {
      map.set(key, value);
    },
  };
}

test('offlineQueue: encola mutaciones y las persiste en storage con clave pq_offline_mutations_v1', async () => {
  const storage = createMemoryStorage();
  const queue = createOfflineQueue({
    storage,
    executor: async () => {},
  });

  const item1 = await queue.enqueue({
    type: 'cambiar_estado_pedido',
    endpoint: '/api/pedidos/10/estado',
    method: 'PATCH',
    payload: { estado_entrega: 'En Cocina' },
    meta: { entityId: 10 },
  });

  const item2 = await queue.enqueue({
    type: 'registrar_pago_pedido',
    endpoint: '/api/pedidos/10/pagos',
    method: 'POST',
    payload: { monto: 25, moneda: 'USD', metodo_pago: 'Efectivo' },
    meta: { entityId: 10 },
  });

  const snap = queue.getSnapshot();
  assert.equal(snap.pendingCount, 2);
  assert.equal(snap.items[0].id, item1.id);
  assert.equal(snap.items[1].id, item2.id);

  const persistedRaw = storage.map.get(OFFLINE_QUEUE_STORAGE_KEY);
  assert.ok(persistedRaw, 'Debe persistir bajo pq_offline_mutations_v1');
  const persisted = JSON.parse(persistedRaw);
  assert.equal(persisted.length, 2);
  assert.equal(persisted[0].type, 'cambiar_estado_pedido');
  assert.equal(persisted[1].type, 'registrar_pago_pedido');
});

test('offlineQueue: hidrata desde storage y ejecuta flush en estricto orden FIFO invalidando queries', async () => {
  const storage = createMemoryStorage();

  // Instancia 1 encola 3 acciones offline
  const queue1 = createOfflineQueue({
    storage,
    executor: async () => {},
  });

  await queue1.enqueue({
    type: 'cambiar_estado_pedido',
    endpoint: '/api/pedidos/1/estado',
    method: 'PATCH',
    payload: { estado_entrega: 'En Cocina' },
  });
  await queue1.enqueue({
    type: 'registrar_pago_pedido',
    endpoint: '/api/pedidos/1/pagos',
    method: 'POST',
    payload: { monto: 10, moneda: 'USD' },
  });
  await queue1.enqueue({
    type: 'completar_compra',
    endpoint: '/api/compras/listas/5/completar',
    method: 'POST',
    payload: {},
  });

  // Instancia 2 simula reinicio de la app y hace flush FIFO
  const executedOrder = [];
  const invalidatedPrefixes = [];
  const events = [];

  const queue2 = createOfflineQueue({
    storage,
    executor: async (item) => {
      executedOrder.push(`${item.method} ${item.endpoint}`);
    },
    onInvalidate: async (prefixes) => {
      invalidatedPrefixes.push(...prefixes);
    },
  });

  queue2.subscribeEvents((ev) => events.push(ev));

  const hydrated = await queue2.hydrate();
  assert.equal(hydrated.length, 3, 'Debe recuperar las 3 mutaciones persistidas');

  const result = await queue2.flush();
  assert.deepEqual(result, { processed: 3, failed: 0, remaining: 0 });
  assert.deepEqual(executedOrder, [
    'PATCH /api/pedidos/1/estado',
    'POST /api/pedidos/1/pagos',
    'POST /api/compras/listas/5/completar',
  ]);
  assert.equal(queue2.getSnapshot().pendingCount, 0);
  assert.equal(JSON.parse(storage.map.get(OFFLINE_QUEUE_STORAGE_KEY)).length, 0);

  // Verifica invalidaciones esperadas
  assert.ok(invalidatedPrefixes.includes('pedidos'));
  assert.ok(invalidatedPrefixes.includes('inventario'));
  assert.ok(invalidatedPrefixes.includes('compras'));
  assert.ok(invalidatedPrefixes.includes('reportes'));

  // Verifica evento de sincronización para toast
  assert.ok(events.some((e) => e.type === 'synced' && e.processedCount === 3));
});

test('offlineQueue: detiene flush FIFO ante error de red sin perder orden ni elementos', async () => {
  const storage = createMemoryStorage();
  let callCount = 0;

  const queue = createOfflineQueue({
    storage,
    executor: async () => {
      callCount += 1;
      if (callCount === 2) {
        const netErr = new Error('Network Error');
        netErr.isNetworkError = true;
        throw netErr;
      }
    },
  });

  await queue.enqueue({
    type: 'cambiar_estado_pedido',
    endpoint: '/api/pedidos/2/estado',
    method: 'PATCH',
    payload: { estado_entrega: 'Listo' },
  });
  await queue.enqueue({
    type: 'registrar_pago_pedido',
    endpoint: '/api/pedidos/2/pagos',
    method: 'POST',
    payload: { monto: 15, moneda: 'USD' },
  });
  await queue.enqueue({
    type: 'cambiar_estado_pedido',
    endpoint: '/api/pedidos/2/estado',
    method: 'PATCH',
    payload: { estado_entrega: 'Entregado' },
  });

  const res = await queue.flush();
  assert.deepEqual(res, { processed: 1, failed: 1, remaining: 2 });
  assert.equal(queue.getSnapshot().pendingCount, 2);
  assert.equal(queue.getSnapshot().items[0].type, 'registrar_pago_pedido');
  assert.equal(queue.getSnapshot().items[0].attempts, 1);
  assert.equal(queue.getSnapshot().items[1].payload.estado_entrega, 'Entregado');
});

test('offlineQueue: helpers isNetworkOfflineError y getInvalidationPrefixesForType', () => {
  assert.equal(isNetworkOfflineError({ isNetworkError: true, message: 'Network Error' }), true);
  assert.equal(isNetworkOfflineError({ message: 'Tiempo de espera agotado' }), true);
  assert.equal(isNetworkOfflineError({ status: 400, message: 'Bad Request' }), false);
  assert.equal(isNetworkOfflineError({ response: { status: 409 }, message: 'Conflict' }), false);

  assert.deepEqual(getInvalidationPrefixesForType('cambiar_estado_pedido'), [
    'pedidos',
    'inventario',
    'reportes',
    'clientes',
  ]);
  assert.deepEqual(getInvalidationPrefixesForType('registrar_pago_pedido'), [
    'pedidos',
    'reportes',
    'clientes',
  ]);
  assert.deepEqual(getInvalidationPrefixesForType('completar_compra'), [
    'compras',
    'inventario',
    'reportes',
  ]);
});
