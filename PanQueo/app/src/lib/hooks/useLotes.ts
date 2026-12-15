import { useData } from "./useData";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";

export const useLotesByIngrediente = (idIngrediente?: EntityId | null) => {
  // Sin id: sin datos (evita GET con "?id_ingrediente=undefined")
  return useData<any>(
    idIngrediente ? `${ENDPOINTS.LOTES}?id_ingrediente=${idIngrediente}` : null,
    `@panqueo/cache_lotes_${idIngrediente}`,
    { initialData: [] },
  );
};
