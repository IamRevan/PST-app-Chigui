export const OFFLINE_QUEUE_STORAGE_KEY = "pq_offline_mutations_v1";

export type OfflineMutationType =
  | "cambiar_estado_pedido"
  | "registrar_pago_pedido"
  | "completar_compra";

export type OfflineHttpMethod = "POST" | "PATCH";

export interface OfflineMutationMeta {
  entityId?: string | number;
  label?: string;
}

export interface OfflineMutationItem {
  id: string;
  type: OfflineMutationType;
  endpoint: string;
  method: OfflineHttpMethod;
  payload: Record<string, any>;
  meta?: OfflineMutationMeta;
  createdAt: string;
  attempts: number;
  lastError?: string;
}

export interface EnqueueMutationInput {
  type: OfflineMutationType;
  endpoint: string;
  method: OfflineHttpMethod;
  payload: Record<string, any>;
  meta?: OfflineMutationMeta;
}

export interface OfflineQueueEvent {
  type: "enqueued" | "synced" | "sync_error";
  processedCount?: number;
  remainingCount: number;
  message: string;
}

export interface OfflineQueueSnapshot {
  items: OfflineMutationItem[];
  pendingCount: number;
  isSyncing: boolean;
  lastSyncAt: string | null;
  lastError: string | null;
}

export interface FlushResult {
  processed: number;
  failed: number;
  remaining: number;
}

export interface QueueStorageAdapter {
  getItem: (key: string) => Promise<string | null>;
  setItem: (key: string, value: string) => Promise<void>;
}

export type QueueMutationExecutor = (item: OfflineMutationItem) => Promise<void>;

export interface OfflineQueueOptions {
  storageKey?: string;
  storage: QueueStorageAdapter;
  executor: QueueMutationExecutor;
  onInvalidate?: (prefixes: string[]) => Promise<void> | void;
}

export function isNetworkOfflineError(error: any): boolean {
  if (!error) return false;
  const status = error.status ?? error.response?.status;
  if (typeof status === "number" && status > 0) return false;
  if (error.response) return false;
  if (error.isNetworkError === true) return true;
  const msg = String(error.message || "");
  return /network|conexi[oó]n|timeout|tiempo de espera|econn|fetch|offline/i.test(msg);
}

export function getInvalidationPrefixesForType(type: OfflineMutationType): string[] {
  if (type === "cambiar_estado_pedido") {
    return ["pedidos", "inventario", "reportes", "clientes"];
  }
  if (type === "registrar_pago_pedido") {
    return ["pedidos", "reportes", "clientes"];
  }
  return ["compras", "inventario", "reportes"];
}

function generateMutationId(): string {
  return `om_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function parseStoredItems(raw: string | null): OfflineMutationItem[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is OfflineMutationItem =>
        Boolean(
          item &&
            typeof item === "object" &&
            typeof item.id === "string" &&
            typeof item.type === "string" &&
            typeof item.endpoint === "string" &&
            (item.method === "POST" || item.method === "PATCH"),
        ),
    );
  } catch {
    return [];
  }
}

export function createOfflineQueue(options: OfflineQueueOptions) {
  const storageKey = options.storageKey || OFFLINE_QUEUE_STORAGE_KEY;
  const stateListeners = new Set<() => void>();
  const eventListeners = new Set<(event: OfflineQueueEvent) => void>();

  let items: OfflineMutationItem[] = [];
  let isSyncing = false;
  let lastSyncAt: string | null = null;
  let lastError: string | null = null;
  let hydrated = false;
  let activeFlushPromise: Promise<FlushResult> | null = null;

  let snapshot: OfflineQueueSnapshot = {
    items: [],
    pendingCount: 0,
    isSyncing: false,
    lastSyncAt: null,
    lastError: null,
  };

  const rebuildSnapshot = (): void => {
    snapshot = {
      items: items.slice(),
      pendingCount: items.length,
      isSyncing,
      lastSyncAt,
      lastError,
    };
  };

  const notifyState = (): void => {
    rebuildSnapshot();
    stateListeners.forEach((listener) => listener());
  };

  const emitEvent = (event: OfflineQueueEvent): void => {
    eventListeners.forEach((listener) => listener(event));
  };

  const persist = async (): Promise<void> => {
    await options.storage.setItem(storageKey, JSON.stringify(items));
  };

  const hydrate = async (): Promise<OfflineMutationItem[]> => {
    if (hydrated) return items.slice();
    try {
      const raw = await options.storage.getItem(storageKey);
      const stored = parseStoredItems(raw);
      // Merge any items enqueued before hydrate completed without duplicating IDs
      const existingIds = new Set(stored.map((item) => item.id));
      const pendingInMemory = items.filter((item) => !existingIds.has(item.id));
      items = [...stored, ...pendingInMemory];
    } catch {
      // Keep current in-memory queue if storage read fails
    }
    hydrated = true;
    notifyState();
    return items.slice();
  };

  const enqueue = async (input: EnqueueMutationInput): Promise<OfflineMutationItem> => {
    if (!hydrated) {
      await hydrate();
    }
    const entry: OfflineMutationItem = {
      id: generateMutationId(),
      type: input.type,
      endpoint: input.endpoint,
      method: input.method,
      payload: input.payload || {},
      meta: input.meta,
      createdAt: new Date().toISOString(),
      attempts: 0,
    };
    items = [...items, entry];
    await persist();
    notifyState();
    emitEvent({
      type: "enqueued",
      remainingCount: items.length,
      message:
        input.meta?.label ||
        "Acción guardada en cola offline. Se sincronizará al volver la conexión.",
    });
    return entry;
  };

  const remove = async (id: string): Promise<void> => {
    if (!hydrated) {
      await hydrate();
    }
    const next = items.filter((item) => item.id !== id);
    if (next.length === items.length) return;
    items = next;
    await persist();
    notifyState();
  };

  const clear = async (): Promise<void> => {
    hydrated = true;
    items = [];
    lastError = null;
    await persist();
    notifyState();
  };

  const flush = async (): Promise<FlushResult> => {
    if (activeFlushPromise) return activeFlushPromise;

    activeFlushPromise = (async () => {
      if (!hydrated) {
        await hydrate();
      }
      if (items.length === 0) {
        return { processed: 0, failed: 0, remaining: 0 };
      }

      isSyncing = true;
      lastError = null;
      notifyState();

      let processed = 0;
      let failed = 0;
      const prefixesToInvalidate = new Set<string>();

      try {
        while (items.length > 0) {
          const current = items[0];
          try {
            await options.executor(current);
            items = items.slice(1);
            processed += 1;
            for (const prefix of getInvalidationPrefixesForType(current.type)) {
              prefixesToInvalidate.add(prefix);
            }
            await persist();
            notifyState();
          } catch (err: any) {
            const status = err?.status ?? err?.response?.status;
            const errMessage = String(err?.message || "Error al sincronizar");
            failed += 1;
            lastError = errMessage;

            // Errores 4xx de negocio/validación no se resolverán reintentando: descartar para no bloquear FIFO
            if (typeof status === "number" && status >= 400 && status < 500) {
              items = items.slice(1);
              await persist();
              notifyState();
              emitEvent({
                type: "sync_error",
                processedCount: processed,
                remainingCount: items.length,
                message: `No se pudo sincronizar una acción: ${errMessage}`,
              });
              continue;
            }

            // Error de red o 5xx: preservar orden FIFO y reintentar luego
            items = [
              {
                ...current,
                attempts: current.attempts + 1,
                lastError: errMessage,
              },
              ...items.slice(1),
            ];
            await persist();
            notifyState();
            break;
          }
        }

        if (processed > 0) {
          lastSyncAt = new Date().toISOString();
          if (options.onInvalidate && prefixesToInvalidate.size > 0) {
            await options.onInvalidate(Array.from(prefixesToInvalidate));
          }
          emitEvent({
            type: "synced",
            processedCount: processed,
            remainingCount: items.length,
            message:
              processed === 1
                ? "1 acción pendiente sincronizada"
                : `${processed} acciones pendientes sincronizadas`,
          });
        }
      } finally {
        isSyncing = false;
        notifyState();
        activeFlushPromise = null;
      }

      return { processed, failed, remaining: items.length };
    })();

    return activeFlushPromise;
  };

  const getSnapshot = (): OfflineQueueSnapshot => snapshot;

  const subscribe = (listener: () => void): (() => void) => {
    stateListeners.add(listener);
    return () => {
      stateListeners.delete(listener);
    };
  };

  const subscribeEvents = (listener: (event: OfflineQueueEvent) => void): (() => void) => {
    eventListeners.add(listener);
    return () => {
      eventListeners.delete(listener);
    };
  };

  return {
    hydrate,
    enqueue,
    flush,
    remove,
    clear,
    getSnapshot,
    subscribe,
    subscribeEvents,
  };
}
