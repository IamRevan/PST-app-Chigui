import { useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import { invalidatePanQueoQueries } from "../queryClient";

export const INVENTARIO_INVALIDATION_PREFIXES = [
  "inventario",
  "reportes",
  "recetas",
];

export const invalidateInventarioQueries = () =>
  invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);

export const useInventario = () => {
  return useData(ENDPOINTS.INVENTARIO, "@panqueo/cache_inventario", {
    initialData: [],
  });
};

export const useIngredienteById = (id) => {
  return useData(
    id ? ENDPOINTS.INVENTARIO_BY_ID(id) : null,
    `@panqueo/cache_inventario_${id}`,
    { initialData: null },
  );
};

export const useAlertasInventario = () => {
  return useData(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_full", {
    initialData: { proximosAVencer: [], stockBajo: [], totalAlertas: 0 },
  });
};

export const useAlertasVencimiento = () => {
  return useData(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_venc", {
    initialData: [],
    transform: (res) => {
      if (Array.isArray(res)) return res;
      return res?.proximosAVencer || [];
    },
  });
};

export const useAlertasStockBajo = () => {
  return useData(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_stock", {
    initialData: [],
    transform: (res) => {
      if (Array.isArray(res)) return res;
      return res?.stockBajo || [];
    },
  });
};

export const useMovimientosInventario = (ingredienteId = null, limit = 30) => {
  const params = [`limit=${limit}`];
  if (ingredienteId) params.unshift(`id_ingrediente=${ingredienteId}`);
  const endpoint = `${ENDPOINTS.INVENTARIO_MOVIMIENTOS}?${params.join("&")}`;
  return useData(
    endpoint,
    ingredienteId ? `@panqueo/cache_movimientos_${ingredienteId}` : "@panqueo/cache_movimientos",
    {
      initialData: { movimientos: [] },
      transform: (d) => d,
    },
  );
};

export const useCrearIngredienteMutation = () => {
  return useMutation({
    mutationFn: (payload) => apiClient.post(ENDPOINTS.INVENTARIO, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};

export const useRegistrarLoteMutation = () => {
  return useMutation({
    mutationFn: (payload) => apiClient.post(ENDPOINTS.LOTES, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};

export const useAjusteInventarioMutation = () => {
  return useMutation({
    mutationFn: (payload) => apiClient.post(ENDPOINTS.AJUSTE_INVENTARIO, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};
