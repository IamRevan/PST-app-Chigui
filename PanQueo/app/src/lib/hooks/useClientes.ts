import { useData } from "./useData";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";

export const useClientes = () => {
  return useData<any>(`${ENDPOINTS.CLIENTES}?limit=100`, "@panqueo/cache_clientes", {
    initialData: [],
  });
};

export const useClienteById = (id?: EntityId | null) => {
  return useData<any>(
    id ? ENDPOINTS.CLIENTE_BY_ID(id) : null,
    `@panqueo/cache_cliente_${id}`,
    { initialData: null },
  );
};

export const useClienteHistorial = (id?: EntityId | null) => {
  return useData<any>(
    id ? ENDPOINTS.CLIENTE_HISTORIAL(id) : null,
    `@panqueo/cache_cliente_historial_${id}`,
    { initialData: [] },
  );
};
