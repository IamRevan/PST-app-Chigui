import { useMemo } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";
import { invalidatePanQueoQueries } from "../queryClient";
import type { PaginationMeta } from "./usePedidos";

export const INVENTARIO_INVALIDATION_PREFIXES = [
  "inventario",
  "reportes",
  "recetas",
];

export interface MovimientosFilters {
  id_ingrediente?: number;
  fecha_desde?: string;
  fecha_hasta?: string;
  tipo?: string;
  limit?: number;
}

export interface InfiniteMovimientosPage {
  movimientos: any[];
  pagination: PaginationMeta;
}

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

const buildMovimientosQueryString = (
  filters: MovimientosFilters,
  page: number,
): string => {
  const params: string[] = [];
  params.push(`page=${page}`);
  params.push(`limit=${filters.limit ?? 20}`);
  if (filters.id_ingrediente) {
    params.push(`id_ingrediente=${encodeURIComponent(String(filters.id_ingrediente))}`);
  }
  if (filters.fecha_desde?.trim()) {
    params.push(`fecha_desde=${encodeURIComponent(filters.fecha_desde.trim())}`);
  }
  if (filters.fecha_hasta?.trim()) {
    params.push(`fecha_hasta=${encodeURIComponent(filters.fecha_hasta.trim())}`);
  }
  if (filters.tipo?.trim()) {
    params.push(`tipo=${encodeURIComponent(filters.tipo.trim())}`);
  }
  return `${ENDPOINTS.INVENTARIO_MOVIMIENTOS}?${params.join("&")}`;
};

export const useInfiniteMovimientos = (filters: MovimientosFilters = {}) => {
  const normalized = useMemo<MovimientosFilters>(
    () => ({
      id_ingrediente: filters.id_ingrediente || undefined,
      fecha_desde: filters.fecha_desde?.trim() || undefined,
      fecha_hasta: filters.fecha_hasta?.trim() || undefined,
      tipo: filters.tipo?.trim() || undefined,
      limit: filters.limit ?? 20,
    }),
    [
      filters.id_ingrediente,
      filters.fecha_desde,
      filters.fecha_hasta,
      filters.tipo,
      filters.limit,
    ],
  );

  const query = useInfiniteQuery<InfiniteMovimientosPage>({
    queryKey: ["inventario", "movimientos", "infinite", normalized],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const page = typeof pageParam === "number" ? pageParam : 1;
      const endpoint = buildMovimientosQueryString(normalized, page);
      const response = await apiClient.get(endpoint);
      const body = response.data;
      const payload = body?.data ?? body ?? {};
      const movimientos = Array.isArray(payload?.movimientos)
        ? payload.movimientos
        : Array.isArray(payload)
          ? payload
          : [];
      const rawPag = payload?.pagination ?? body?.pagination;
      const limit = normalized.limit ?? 20;
      const total =
        typeof rawPag?.total === "number" ? rawPag.total : movimientos.length;
      const totalPages =
        typeof rawPag?.totalPages === "number"
          ? rawPag.totalPages
          : total === 0
            ? 0
            : Math.ceil(total / limit);
      const pagination: PaginationMeta = {
        page: typeof rawPag?.page === "number" ? rawPag.page : page,
        limit: typeof rawPag?.limit === "number" ? rawPag.limit : limit,
        total,
        totalPages,
        hasMore:
          typeof rawPag?.hasMore === "boolean"
            ? rawPag.hasMore
            : page < totalPages,
      };
      return { movimientos, pagination };
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination?.hasMore ? lastPage.pagination.page + 1 : undefined,
  });

  const movimientos = useMemo(() => {
    const pages = query.data?.pages ?? [];
    return pages.flatMap((p) => p.movimientos);
  }, [query.data?.pages]);

  const lastPage = query.data?.pages?.[query.data.pages.length - 1];
  const total = lastPage?.pagination?.total ?? movimientos.length;

  return {
    movimientos,
    pages: query.data?.pages ?? [],
    total,
    loading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: Boolean(query.hasNextPage),
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
    error: query.error
      ? (query.error as Error).message || "Error al cargar movimientos"
      : null,
  };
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
