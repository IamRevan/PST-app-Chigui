import { QueryClient } from "@tanstack/react-query";

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 600_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
  },
});

/**
 * Extrae el primer segmento lógico de un endpoint para usarlo como prefijo de queryKey.
 * Ej: "/api/pedidos?limit=100" -> "pedidos", "/api/inventario/alertas" -> "inventario".
 */
export function getQueryPrefix(endpoint?: string | null): string {
  if (!endpoint || typeof endpoint !== "string") return "default";
  const pathWithoutQuery = endpoint.split("?")[0].replace(/^\/+/, "");
  const withoutApi = pathWithoutQuery.startsWith("api/")
    ? pathWithoutQuery.slice(4)
    : pathWithoutQuery;
  const firstSegment = withoutApi.split("/")[0];
  return firstSegment || "default";
}

/**
 * Invalida todas las queries cuyo primer segmento de queryKey coincida
 * con alguno de los prefijos indicados.
 */
export function invalidatePanQueoQueries(
  prefixes: string | string[] = [],
): Promise<void> {
  const list = Array.isArray(prefixes) ? prefixes : [prefixes];
  const normalized = list
    .filter((item): item is string => typeof item === "string" && item.trim().length > 0)
    .map((item) => item.trim());

  if (normalized.length === 0) {
    return Promise.resolve();
  }

  return queryClient.invalidateQueries({
    predicate: (query) => {
      const firstSegment = query.queryKey?.[0];
      return typeof firstSegment === "string" && normalized.includes(firstSegment);
    },
  });
}
