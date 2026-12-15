import { useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import { invalidatePanQueoQueries } from "../queryClient";

export const PEDIDOS_INVALIDATION_PREFIXES = [
  "pedidos",
  "inventario",
  "reportes",
  "clientes",
];

export const invalidatePedidosQueries = () =>
  invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);

export const usePedidos = () => {
  return useData(`${ENDPOINTS.PEDIDOS}?limit=100`, "@panqueo/cache_pedidos", {
    initialData: [],
  });
};

export const usePedidosEntregados = () => {
  return useData(ENDPOINTS.PEDIDOS_ENTREGADOS, "@panqueo/cache_pedidos_entregados", {
    initialData: [],
  });
};

export const usePedidoById = (id) => {
  return useData(
    id ? ENDPOINTS.PEDIDO_BY_ID(id) : null,
    `@panqueo/cache_pedido_${id}`,
    { initialData: null },
  );
};

export const usePedidoPagos = (id) => {
  return useData(
    id ? ENDPOINTS.PEDIDO_PAGOS(id) : null,
    `@panqueo/cache_pedido_pagos_${id}`,
    {
      initialData: { pagos: [], total_abonado_usd: 0, saldo_pendiente_usd: 0 },
      transform: (d) => d,
    },
  );
};

export const useCrearPedidoMutation = () => {
  return useMutation({
    mutationFn: (payload) => apiClient.post(ENDPOINTS.PEDIDOS, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};

export const useCambiarEstadoPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }) =>
      apiClient.patch(ENDPOINTS.PEDIDO_ESTADO(pedidoId), payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};

export const useRegistrarPagoPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }) =>
      apiClient.post(ENDPOINTS.PEDIDO_PAGOS(pedidoId), payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(["pedidos", "reportes", "clientes"]);
    },
  });
};

export const useCancelarPedidoMutation = () => {
  return useMutation({
    mutationFn: ({ pedidoId, payload }) =>
      apiClient.post(ENDPOINTS.PEDIDO_CANCELAR(pedidoId), payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};
