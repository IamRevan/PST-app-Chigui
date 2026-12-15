import { useCallback, useRef, useSyncExternalStore } from "react";
import { useQuery } from "@tanstack/react-query";
import apiClient from "../api/client";
import type { ApiError } from "../api/client";
import { getItem, setItem } from "../utils/storage";
import { getQueryPrefix, queryClient } from "../queryClient";

export interface UseDataOptions<TData = any, TRaw = any> {
  initialData?: TData;
  queryPrefix?: string;
  transform?: (raw: TRaw) => TData;
  silentFail?: boolean;
}

export interface UseDataResult<TData = any> {
  data: TData;
  loading: boolean;
  error: string | null;
  isOffline: boolean;
  refetch: () => Promise<any>;
}

const offlineMap = new Map<string, boolean>();
const offlineListeners = new Set<() => void>();

function setOfflineState(stateKey: string, value: boolean): void {
  if (!stateKey) return;
  if (offlineMap.get(stateKey) === value) return;
  offlineMap.set(stateKey, value);
  for (const listener of offlineListeners) {
    listener();
  }
}

function subscribeOffline(listener: () => void): () => void {
  offlineListeners.add(listener);
  return () => {
    offlineListeners.delete(listener);
  };
}

function unwrapResponseData<TData = any>(
  rawData: any,
  transform?: (raw: any) => TData,
): TData {
  const responseData = rawData?.data !== undefined ? rawData.data : rawData;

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
          return responseData[key] as TData;
        }
      }
    }
  }

  return responseData as TData;
}

/**
 * Hook genérico para obtener datos de la API con TanStack Query y cachearlos localmente.
 * Soporta Offline-first: si la API falla por red, carga la caché anterior de AsyncStorage.
 * Protegido contra ciclos de re-render ("Maximum update depth exceeded")
 * mediante useRef para estabilizar callbacks y opciones dinámicas.
 */
export const useData = <TData = any>(
  endpoint: string | null | undefined,
  cacheKey?: string | null,
  options: UseDataOptions<TData> = {},
): UseDataResult<TData> => {
  const optionsRef = useRef<UseDataOptions<TData>>(options);
  optionsRef.current = options;

  const endpointRef = useRef(endpoint);
  endpointRef.current = endpoint;

  const fallbackData = (
    options?.initialData !== undefined ? options.initialData : []
  ) as TData;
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

  const query = useQuery<TData>({
    queryKey,
    enabled: Boolean(endpoint),
    queryFn: async () => {
      const opts = optionsRef.current || {};
      const fallback = (
        opts.initialData !== undefined ? opts.initialData : []
      ) as TData;

      try {
        const response = await apiClient.get(endpoint as string);
        const responseData = unwrapResponseData<TData>(
          response.data,
          opts.transform,
        );
        setOfflineState(stateKey, false);

        if (cacheKey) {
          await setItem(cacheKey, responseData);
        }

        return responseData;
      } catch (err) {
        const apiErr = err as ApiError;
        console.warn(`Error fetching ${endpoint}:`, apiErr?.message);
        const hasHttpResponse = Boolean(apiErr?.response || apiErr?.status);

        if (hasHttpResponse) {
          // Errores HTTP 4xx/5xx del servidor NO son estado offline ni se ocultan con caché vieja
          setOfflineState(stateKey, false);
          if (opts.silentFail) {
            const existing = queryClient.getQueryData<TData>(queryKey);
            return existing !== undefined ? existing : fallback;
          }
          throw new Error(
            apiErr?.message || `Error del servidor (${apiErr?.status})`,
          );
        }

        setOfflineState(stateKey, true);

        // Intentar cargar de caché solo cuando falla la conectividad de red
        if (cacheKey) {
          try {
            const cached = await getItem<TData>(cacheKey);
            if (cached) {
              return cached;
            }
          } catch (cacheErr) {
            console.warn("Error reading cache:", cacheErr);
          }
        }

        if (opts.silentFail) {
          const existing = queryClient.getQueryData<TData>(queryKey);
          return existing !== undefined ? existing : fallback;
        }

        throw new Error(apiErr?.message || "Error de conexión");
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

  const data = (query.data !== undefined ? query.data : fallbackData) as TData;
  const loading = Boolean(endpoint) && query.isLoading;
  const error = query.error
    ? (query.error as Error).message || "Error de conexión"
    : null;

  return { data, loading, error, isOffline, refetch };
};
