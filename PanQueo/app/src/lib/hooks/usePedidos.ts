import { useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";
import { invalidatePanQueoQueries, queryClient } from "../queryClient";

export const PEDIDOS_INVALIDATION_PREFIXES = [
  "pedidos",
  "inventario",
  "reportes",
  "clientes",
];

export const invalidatePedidosQueries = () =>
  invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);

export const usePedidos = () => {
  return useData<any>(`${ENDPOINTS.PEDIDOS}?limit=100`, "@panqueo/cache_pedidos", {
    initialData: [],
  });
};

export const usePedidosEntregados = () => {
  return useData<any>(ENDPOINTS.PEDIDOS_ENTREGADOS, "@panqueo/cache_pedidos_entregados", {
    initialData: [],
  });
};

export const usePedidoById = (id?: EntityId | null) => {
  return useData<any>(
    id ? ENDPOINTS.PEDIDO_BY_ID(id) : null,
    `@panqueo/cache_pedido_${id}`,
    { initialData: null },
  );
};

export const usePedidoPagos = (id?: EntityId | null) => {
  return useData<any>(
    id ? ENDPOINTS.PEDIDO_PAGOS(id) : null,
    `@panqueo/cache_pedido_pagos_${id}`,
    {
      initialData: { pagos: [], total_abonado_usd: 0, saldo_pendiente_usd: 0 },
      transform: (d: any) => d,
    },
  );
};

export const useCrearPedidoMutation = () => {
  return useMutation({
    mutationFn: (payload: any) => apiClient.post(ENDPOINTS.PEDIDOS, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};

export interface PedidoActionVariables {
  pedidoId: EntityId;
  payload: any;
}

const patchPedidoData = (
  old: any,
  pedidoId: EntityId,
  patch: Record<string, any>,
): any => {
  const targetId = Number(pedidoId);
  if (Array.isArray(old)) {
    return old.map((item) =>
      Number(item?.id_pedido) === targetId ? { ...item, ...patch } : item,
    );
  }
  if (old && typeof old === "object") {
    if (Array.isArray(old.pedidos)) {
      return {
        ...old,
        pedidos: old.pedidos.map((item: any) =>
          Number(item?.id_pedido) === targetId ? { ...item, ...patch } : item,
        ),
      };
    }
    if (Number(old.id_pedido) === targetId) {
      return { ...old, ...patch };
    }
  }
  return old;
};

export const useCambiarEstadoPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }: PedidoActionVariables) =>
      apiClient.patch(ENDPOINTS.PEDIDO_ESTADO(pedidoId), payload),
    onMutate: async ({ pedidoId, payload }) => {
      await queryClient.cancelQueries({ queryKey: ["pedidos"] });
      const previousQueries = queryClient.getQueriesData({
        queryKey: ["pedidos"],
      });
      if (payload && typeof payload === "object") {
        queryClient.setQueriesData({ queryKey: ["pedidos"] }, (old) =>
          patchPedidoData(old, pedidoId, payload),
        );
      }
      return { previousQueries };
    },
    onError: (_err, _vars, context) => {
      if (!context?.previousQueries) return;
      for (const [key, data] of context.previousQueries) {
        queryClient.setQueryData(key, data);
      }
    },
    onSettled: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};

export const useRegistrarPagoPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }: PedidoActionVariables) =>
      apiClient.post(ENDPOINTS.PEDIDO_PAGOS(pedidoId), payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(["pedidos", "reportes", "clientes"]);
    },
  });
};

export const useCancelarPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }: PedidoActionVariables) =>
      apiClient.post(ENDPOINTS.PEDIDO_CANCELAR(pedidoId), payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};
