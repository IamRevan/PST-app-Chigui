import { useSyncExternalStore } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import NetInfo from "@react-native-community/netinfo";
import type { NetInfoSubscription } from "@react-native-community/netinfo";
import apiClient from "./api/client";
import { ENDPOINTS } from "./api/endpoints";
import type { EntityId } from "./api/endpoints";
import { invalidatePanQueoQueries } from "./queryClient";
import {
  OFFLINE_QUEUE_STORAGE_KEY,
  createOfflineQueue,
  getInvalidationPrefixesForType,
  isNetworkOfflineError,
} from "./offlineQueueCore";
import type {
  EnqueueMutationInput,
  FlushResult,
  OfflineMutationItem,
  OfflineMutationType,
  OfflineQueueEvent,
  OfflineQueueSnapshot,
} from "./offlineQueueCore";

export {
  OFFLINE_QUEUE_STORAGE_KEY,
  createOfflineQueue,
  getInvalidationPrefixesForType,
  isNetworkOfflineError,
};
export type {
  EnqueueMutationInput,
  FlushResult,
  OfflineMutationItem,
  OfflineMutationType,
  OfflineQueueEvent,
  OfflineQueueSnapshot,
};

const asyncStorageAdapter = {
  getItem: (key: string) => AsyncStorage.getItem(key),
  setItem: (key: string, value: string) => AsyncStorage.setItem(key, value),
};

const executeOfflineMutation = async (item: OfflineMutationItem): Promise<void> => {
  if (item.method === "PATCH") {
    await apiClient.patch(item.endpoint, item.payload);
    return;
  }
  await apiClient.post(item.endpoint, item.payload);
};

export const offlineQueue = createOfflineQueue({
  storageKey: OFFLINE_QUEUE_STORAGE_KEY,
  storage: asyncStorageAdapter,
  executor: executeOfflineMutation,
  onInvalidate: (prefixes) => invalidatePanQueoQueries(prefixes),
});

let netInfoSub: NetInfoSubscription | null = null;
let listenerRefs = 0;

export async function checkIsDeviceOffline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return !state.isConnected || state.isInternetReachable === false;
  } catch {
    return false;
  }
}

export function startOfflineQueueSync(): () => void {
  listenerRefs += 1;
  void offlineQueue.hydrate().then((items) => {
    if (items.length > 0) {
      void checkIsDeviceOffline().then((offline) => {
        if (!offline) {
          void offlineQueue.flush();
        }
      });
    }
  });

  if (!netInfoSub) {
    netInfoSub = NetInfo.addEventListener((state) => {
      const online = Boolean(state.isConnected) && state.isInternetReachable !== false;
      if (online && offlineQueue.getSnapshot().pendingCount > 0) {
        void offlineQueue.flush();
      }
    });
  }

  return () => {
    listenerRefs = Math.max(0, listenerRefs - 1);
    if (listenerRefs === 0 && netInfoSub) {
      netInfoSub();
      netInfoSub = null;
    }
  };
}

export const enqueueOfflineMutation = (input: EnqueueMutationInput) =>
  offlineQueue.enqueue(input);

export const enqueueCambiarEstadoPedido = (
  pedidoId: EntityId,
  payload: Record<string, any>,
) =>
  offlineQueue.enqueue({
    type: "cambiar_estado_pedido",
    endpoint: ENDPOINTS.PEDIDO_ESTADO(pedidoId),
    method: "PATCH",
    payload,
    meta: {
      entityId: pedidoId,
      label: payload?.estado_entrega
        ? `Pedido #${pedidoId} → ${payload.estado_entrega} (en cola offline)`
        : `Actualización de pedido #${pedidoId} guardada offline`,
    },
  });

export const enqueueRegistrarPagoPedido = (
  pedidoId: EntityId,
  payload: Record<string, any>,
) =>
  offlineQueue.enqueue({
    type: "registrar_pago_pedido",
    endpoint: ENDPOINTS.PEDIDO_PAGOS(pedidoId),
    method: "POST",
    payload,
    meta: {
      entityId: pedidoId,
      label: `Abono del pedido #${pedidoId} guardado en cola offline`,
    },
  });

export const enqueueCompletarCompra = (
  listaId: EntityId,
  payload: Record<string, any> = {},
) =>
  offlineQueue.enqueue({
    type: "completar_compra",
    endpoint: ENDPOINTS.LISTA_COMPRA_COMPLETAR(listaId),
    method: "POST",
    payload,
    meta: {
      entityId: listaId,
      label: `Compra #${listaId} guardada en cola offline`,
    },
  });

export const flushOfflineQueue = (): Promise<FlushResult> => offlineQueue.flush();

export const subscribeOfflineQueueEvents = (
  listener: (event: OfflineQueueEvent) => void,
) => offlineQueue.subscribeEvents(listener);

export interface UseOfflineQueueResult extends OfflineQueueSnapshot {
  flush: () => Promise<FlushResult>;
  clear: () => Promise<void>;
  remove: (id: string) => Promise<void>;
}

export function useOfflineQueue(): UseOfflineQueueResult {
  const snap = useSyncExternalStore(
    offlineQueue.subscribe,
    offlineQueue.getSnapshot,
    offlineQueue.getSnapshot,
  );

  return {
    ...snap,
    flush: offlineQueue.flush,
    clear: offlineQueue.clear,
    remove: offlineQueue.remove,
  };
}
