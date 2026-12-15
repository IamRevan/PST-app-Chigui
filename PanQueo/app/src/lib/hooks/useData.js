import { useCallback, useRef, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import apiClient from "../api/client";
import { getItem, setItem } from "../utils/storage";
import { getQueryPrefix, queryClient } from "../queryClient";

const offlineMap = new Map();
const offlineListeners = new Set();

function setOfflineState(stateKey, value) {
  if (!stateKey) return;
  if (offlineMap.get(stateKey) === value) return;
  offlineMap.set(stateKey, value);
  for (const listener of offlineListeners) {
    listener();
  }
}

function subscribeOffline(listener) {
  offlineListeners.add(listener);
  return () => offlineListeners.delete(listener);
}

function unwrapResponseData(rawData, transform) {
  let responseData = rawData?.data !== undefined ? rawData.data : rawData;

  if (typeof transform === "function") {
    return transform(responseData);
  }

  if (responseData && !Array.isArray(responseData)) {
    // No desenvolver objetos de reporte/resumen que contienen métricas junto a listas
    const isReportSummary =
      responseData.totalProducido !== undefined ||
      responseData.producidosPorReceta !== undefined ||
      responseData.totalLotesVencidos !== undefined ||
      responseData.totalRegistros !== undefined ||
      responseData.totalAbonado !== undefined;

    if (!isReportSummary) {
      const listKeys = [
        "pedidos",
        "clientes",
        "ingredientes",
        "recetas",
        "listas",
        "rows",
      ];
      for (const key of listKeys) {
        if (Array.isArray(responseData[key])) {
          return responseData[key];
        }
      }
    }
  }

  return responseData;
}

/**
 * Hook genérico para obtener datos de la API con TanStack Query y cachearlos localmente.
 * Soporta Offline-first: si la API falla por red, carga la caché anterior de AsyncStorage.
 * Protegido contra ciclos de re-render ("Maximum update depth exceeded")
 * mediante useRef para estabilizar callbacks y opciones dinámicas.
 */
export const useData = (endpoint, cacheKey, options = {}) => {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const endpointRef = useRef(endpoint);
  endpointRef.current = endpoint;

  const fallbackData =
    options?.initialData !== undefined ? options.initialData : [];
  const prefix = options?.queryPrefix || getQueryPrefix(endpoint);
  const queryKey = endpoint
    ? [prefix, endpoint, cacheKey || null]
    : ["disabled", cacheKey || "none"];
  const stateKey = endpoint ? `${endpoint}::${cacheKey || ""}` : "";

  const isOffline = useSyncExternalStore(
    subscribeOffline,
    () => (endpoint ? Boolean(offlineMap.get(stateKey)) : false),
    () => false,
  );

  const query = useQuery({
    queryKey,
    enabled: Boolean(endpoint),
    queryFn: async () => {
      const opts = optionsRef.current || {};
      const fallback =
        opts.initialData !== undefined ? opts.initialData : [];

      try {
        const response = await apiClient.get(endpoint);
        const responseData = unwrapResponseData(response.data, opts.transform);
        setOfflineState(stateKey, false);

        if (cacheKey) {
          await setItem(cacheKey, responseData);
        }

        return responseData;
      } catch (err) {
        console.warn(`Error fetching ${endpoint}:`, err.message);
        const hasHttpResponse = Boolean(err?.response || err?.status);

        if (hasHttpResponse) {
          // Errores HTTP 4xx/5xx del servidor NO son estado offline ni se ocultan con caché vieja
          setOfflineState(stateKey, false);
          if (opts.silentFail) {
            const existing = queryClient.getQueryData(queryKey);
            return existing !== undefined ? existing : fallback;
          }
          throw new Error(
            err?.message || `Error del servidor (${err?.status})`,
          );
        }

        setOfflineState(stateKey, true);

        // Intentar cargar de caché solo cuando falla la conectividad de red
        if (cacheKey) {
          try {
            const cached = await getItem(cacheKey);
            if (cached) {
              return cached;
            }
          } catch (cacheErr) {
            console.warn("Error reading cache:", cacheErr);
          }
        }

        if (opts.silentFail) {
          const existing = queryClient.getQueryData(queryKey);
          return existing !== undefined ? existing : fallback;
        }

        throw new Error(err?.message || "Error de conexión");
      }
    },
  });

  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;

  // refetch debe tener identidad estable: lo usamos como dependencia en
  // useFocusEffect/useCallback de las pantallas. Si se recreara en cada render,
  // provocaría un bucle "Maximum update depth exceeded".
  const refetch = useCallback(() => {
    if (!endpointRef.current) {
      return Promise.resolve();
    }
    return refetchRef.current();
  }, []);

  const data = query.data !== undefined ? query.data : fallbackData;
  const loading = Boolean(endpoint) && query.isLoading;
  const error = query.error
    ? query.error.message || "Error de conexión"
    : null;

  return { data, loading, error, isOffline, refetch };
};
