import { useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";
import { invalidatePanQueoQueries } from "../queryClient";

export const INVENTARIO_INVALIDATION_PREFIXES = [
  "inventario",
  "reportes",
  "recetas",
];

export const invalidateInventarioQueries = () =>
  invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);

export const useInventario = () => {
  return useData<any>(ENDPOINTS.INVENTARIO, "@panqueo/cache_inventario", {
    initialData: [],
  });
};

export const useIngredienteById = (id?: EntityId | null) => {
  return useData<any>(
    id ? ENDPOINTS.INVENTARIO_BY_ID(id) : null,
    `@panqueo/cache_inventario_${id}`,
    { initialData: null },
  );
};

export const useAlertasInventario = () => {
  return useData<any>(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_full", {
    initialData: { proximosAVencer: [], stockBajo: [], totalAlertas: 0 },
  });
};

export const useAlertasVencimiento = () => {
  return useData<any>(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_venc", {
    initialData: [],
    transform: (res: any) => {
      if (Array.isArray(res)) return res;
      return res?.proximosAVencer || [];
    },
  });
};

export const useAlertasStockBajo = () => {
  return useData<any>(ENDPOINTS.INVENTARIO_ALERTAS, "@panqueo/cache_alertas_stock", {
    initialData: [],
    transform: (res: any) => {
      if (Array.isArray(res)) return res;
      return res?.stockBajo || [];
    },
  });
};

export const useMovimientosInventario = (
  ingredienteId: EntityId | null = null,
  limit = 30,
) => {
  const params = [`limit=${limit}`];
  if (ingredienteId) params.unshift(`id_ingrediente=${ingredienteId}`);
  const endpoint = `${ENDPOINTS.INVENTARIO_MOVIMIENTOS}?${params.join("&")}`;
  return useData<any>(
    endpoint,
    ingredienteId ? `@panqueo/cache_movimientos_${ingredienteId}` : "@panqueo/cache_movimientos",
    {
      initialData: { movimientos: [] },
      transform: (d: any) => d,
    },
  );
};

export const useCrearIngredienteMutation = () => {
  return useMutation({
    mutationFn: (payload: any) => apiClient.post(ENDPOINTS.INVENTARIO, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};

export const useRegistrarLoteMutation = () => {
  return useMutation({
    mutationFn: (payload: any) => apiClient.post(ENDPOINTS.LOTES, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};

export const useAjusteInventarioMutation = () => {
  return useMutation({
    mutationFn: (payload: any) => apiClient.post(ENDPOINTS.AJUSTE_INVENTARIO, payload),
    onSuccess: async () => {
      await invalidatePanQueoQueries(INVENTARIO_INVALIDATION_PREFIXES);
    },
  });
};
