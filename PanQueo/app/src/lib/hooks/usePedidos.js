import { useData } from "./useData";
import { ENDPOINTS } from "../api/endpoints";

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
