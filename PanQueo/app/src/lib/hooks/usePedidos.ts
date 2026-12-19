import { useMemo } from "react";
import { useInfiniteQuery, useMutation } from "@tanstack/react-query";
import { useData } from "./useData";
import apiClient from "../api/client";
import { ENDPOINTS } from "../api/endpoints";
import type { EntityId } from "../api/endpoints";
import { invalidatePanQueoQueries, queryClient } from "../queryClient";
import {
  checkIsDeviceOffline,
  enqueueCambiarEstadoPedido,
  enqueueRegistrarPagoPedido,
  isNetworkOfflineError,
} from "../offlineQueue";
import type { OfflineMutationItem } from "../offlineQueue";

export const PEDIDOS_INVALIDATION_PREFIXES = [
  "pedidos",
  "inventario",
  "reportes",
  "clientes",
];

export interface PaginationMeta {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface PedidosFilters {
  fecha_desde?: string;
  fecha_hasta?: string;
  estado_entrega?: string;
  q?: string;
  limit?: number;
}

export interface InfinitePedidosPage {
  pedidos: any[];
  total: number;
  pagination: PaginationMeta;
}

export interface OfflineQueuedResult {
  queuedOffline: true;
  offlineItem: OfflineMutationItem;
}

export const invalidatePedidosQueries = () =>
  invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);

export const usePedidos = () => {
  return useData<any>(`${ENDPOINTS.PEDIDOS}?limit=100`, "@panqueo/cache_pedidos", {
    initialData: [],
  });
};

const buildPedidosQueryString = (filters: PedidosFilters, page: number): string => {
  const params: string[] = [];
  params.push(`page=${page}`);
  params.push(`limit=${filters.limit ?? 20}`);
  if (filters.fecha_desde?.trim()) {
    params.push(`fecha_desde=${encodeURIComponent(filters.fecha_desde.trim())}`);
  }
  if (filters.fecha_hasta?.trim()) {
    params.push(`fecha_hasta=${encodeURIComponent(filters.fecha_hasta.trim())}`);
  }
  if (filters.estado_entrega?.trim()) {
    params.push(`estado_entrega=${encodeURIComponent(filters.estado_entrega.trim())}`);
  }
  if (filters.q?.trim()) {
    params.push(`q=${encodeURIComponent(filters.q.trim())}`);
  }
  return `${ENDPOINTS.PEDIDOS}?${params.join("&")}`;
};

export const useInfinitePedidos = (filters: PedidosFilters = {}) => {
  const normalized = useMemo<PedidosFilters>(
    () => ({
      fecha_desde: filters.fecha_desde?.trim() || undefined,
      fecha_hasta: filters.fecha_hasta?.trim() || undefined,
      estado_entrega: filters.estado_entrega?.trim() || undefined,
      q: filters.q?.trim() || undefined,
      limit: filters.limit ?? 20,
    }),
    [
      filters.fecha_desde,
      filters.fecha_hasta,
      filters.estado_entrega,
      filters.q,
      filters.limit,
    ],
  );

  const query = useInfiniteQuery<InfinitePedidosPage>({
    queryKey: ["pedidos", "infinite", normalized],
    initialPageParam: 1,
    queryFn: async ({ pageParam }) => {
      const page = typeof pageParam === "number" ? pageParam : 1;
      const endpoint = buildPedidosQueryString(normalized, page);
      const response = await apiClient.get(endpoint);
      const body = response.data;
      const payload = body?.data ?? body ?? {};
      const pedidos = Array.isArray(payload?.pedidos)
        ? payload.pedidos
        : Array.isArray(payload)
          ? payload
          : [];
      const rawPag = payload?.pagination ?? body?.pagination;
      const limit = normalized.limit ?? 20;
      const total =
        typeof rawPag?.total === "number"
          ? rawPag.total
          : typeof payload?.total === "number"
            ? payload.total
            : pedidos.length;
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
      return { pedidos, total, pagination };
    },
    getNextPageParam: (lastPage) =>
      lastPage.pagination?.hasMore ? lastPage.pagination.page + 1 : undefined,
  });

  const pedidos = useMemo(() => {
    const pages = query.data?.pages ?? [];
    return pages.flatMap((p) => p.pedidos);
  }, [query.data?.pages]);

  const lastPage = query.data?.pages?.[query.data.pages.length - 1];
  const total = lastPage?.pagination?.total ?? pedidos.length;

  return {
    pedidos,
    pages: query.data?.pages ?? [],
    total,
    loading: query.isLoading,
    isFetching: query.isFetching,
    isFetchingNextPage: query.isFetchingNextPage,
    hasNextPage: Boolean(query.hasNextPage),
    fetchNextPage: query.fetchNextPage,
    refetch: query.refetch,
    error: query.error
      ? (query.error as Error).message || "Error al cargar pedidos"
      : null,
  };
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
    // Soporte para cache de useInfiniteQuery ({ pages: [...], pageParams: [...] })
    if (Array.isArray(old.pages)) {
      return {
        ...old,
        pages: old.pages.map((page: any) =>
          page && Array.isArray(page.pedidos)
            ? {
                ...page,
                pedidos: page.pedidos.map((item: any) =>
                  Number(item?.id_pedido) === targetId
                    ? { ...item, ...patch }
                    : item,
                ),
              }
            : page,
        ),
      };
    }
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
  return useMutation<any, any, PedidoActionVariables, { previousQueries: [readonly unknown[], unknown][] }>({
    mutationFn: async ({ pedidoId, payload }: PedidoActionVariables) => {
      const offline = await checkIsDeviceOffline();
      if (offline) {
        const offlineItem = await enqueueCambiarEstadoPedido(pedidoId, payload);
        return { queuedOffline: true, offlineItem } satisfies OfflineQueuedResult;
      }
      try {
        return await apiClient.patch(ENDPOINTS.PEDIDO_ESTADO(pedidoId), payload);
      } catch (err) {
        if (isNetworkOfflineError(err)) {
          const offlineItem = await enqueueCambiarEstadoPedido(pedidoId, payload);
          return { queuedOffline: true, offlineItem } satisfies OfflineQueuedResult;
        }
        throw err;
      }
    },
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
    onSettled: async (data) => {
      // Si la mutación quedó en cola offline, conservar el estado optimista en cache
      if (data?.queuedOffline) return;
      await invalidatePanQueoQueries(PEDIDOS_INVALIDATION_PREFIXES);
    },
  });
};

export const useRegistrarPagoPedidoMutation = () => {
  return useMutation<any, any, PedidoActionVariables, { previousQueries: [readonly unknown[], unknown][] }>({
    mutationFn: async ({ pedidoId, payload }: PedidoActionVariables) => {
      const offline = await checkIsDeviceOffline();
      if (offline) {
        const offlineItem = await enqueueRegistrarPagoPedido(pedidoId, payload);
        return { queuedOffline: true, offlineItem } satisfies OfflineQueuedResult;
      }
      try {
        return await apiClient.post(ENDPOINTS.PEDIDO_PAGOS(pedidoId), payload);
      } catch (err) {
        if (isNetworkOfflineError(err)) {
          const offlineItem = await enqueueRegistrarPagoPedido(pedidoId, payload);
          return { queuedOffline: true, offlineItem } satisfies OfflineQueuedResult;
        }
        throw err;
      }
    },
    onMutate: async ({ pedidoId, payload }) => {
      await queryClient.cancelQueries({ queryKey: ["pedidos"] });
      const previousQueries = queryClient.getQueriesData({
        queryKey: ["pedidos"],
      });

      const montoNum = Number(payload?.monto ?? 0);
      const isUsd = !payload?.moneda || payload.moneda === "USD";
      if (Number.isFinite(montoNum) && montoNum > 0 && isUsd) {
        queryClient.setQueriesData({ queryKey: ["pedidos"] }, (old: any) => {
          if (old && typeof old === "object" && Number(old.id_pedido) === Number(pedidoId)) {
            const prevAbonado = Number(old.monto_abonado ?? 0);
            const total = Number(old.total_venta ?? 0);
            const nextAbonado = Math.round((prevAbonado + montoNum) * 100) / 100;
            const nextEstadoPago =
              total > 0 && nextAbonado >= total ? "Pagado" : "Abonado";
            return {
              ...old,
              monto_abonado: nextAbonado,
              estado_pago: nextEstadoPago,
            };
          }
          return old;
        });
      }

      return { previousQueries };
    },
    onError: (_err, _vars, context) => {
      if (!context?.previousQueries) return;
      for (const [key, data] of context.previousQueries) {
        queryClient.setQueryData(key, data);
      }
    },
    onSuccess: async (data) => {
      if (data?.queuedOffline) return;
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
