import { useData } from "./useData";
import { ENDPOINTS } from "../api/endpoints";

export const useReportesProduccion = (
  fechaInicio: string | null = null,
  fechaFin: string | null = null,
) => {
  let endpoint: string = ENDPOINTS.REPORTES_PRODUCCION;
  if (fechaInicio && fechaFin) {
    endpoint += `?fecha_inicio=${fechaInicio}&fecha_fin=${fechaFin}`;
  }
  return useData<any>(endpoint, "@panqueo/cache_rep_prod", {
    initialData: { totalProducido: 0, producidosPorReceta: {}, pedidos: [] },
    transform: (d: any) => d,
  });
};

export const useReportesMermas = () => {
  return useData<any>(ENDPOINTS.REPORTES_MERMAS, "@panqueo/cache_rep_mermas", {
    initialData: { totalLotesVencidos: 0, mermaTotal: 0, mermaValorEstimado: 0, lotes: [] },
  });
};

export const useReportesTrazabilidad = (limit = 50) => {
  return useData<any>(
    `${ENDPOINTS.REPORTES_TRAZABILIDAD}?limit=${limit}`,
    "@panqueo/cache_rep_trazabilidad",
    {
      initialData: { totalRegistros: 0, totalConsumido: 0, violacionesFEFO: 0, registros: [] },
    },
  );
};

export const useReportesBalance = (
  fechaInicio: string | null = null,
  fechaFin: string | null = null,
) => {
  let endpoint: string = ENDPOINTS.REPORTES_BALANCE;
  if (fechaInicio && fechaFin) {
    endpoint += `?fecha_inicio=${fechaInicio}&fecha_fin=${fechaFin}`;
  }
  return useData<any>(endpoint, "@panqueo/cache_rep_balance", {
    initialData: { total_ingresos: 0, total_pendientes: 0, desglose: [] },
  });
};

export const useReportesCierreCaja = (
  fecha: string | null = null,
  enabled = true,
) => {
  const endpoint = !enabled
    ? null
    : fecha
      ? `${ENDPOINTS.REPORTES_CIERRE_CAJA}?fecha=${fecha}`
      : ENDPOINTS.REPORTES_CIERRE_CAJA;
  return useData<any>(endpoint, `@panqueo/cache_rep_cierre_${fecha || "hoy"}`, {
    initialData: {
      fecha: fecha || null,
      total_usd: 0,
      total_bs_estimado: 0,
      cantidad_pagos: 0,
      por_metodo: [],
      pagos: [],
    },
    transform: (d: any) => d,
  });
};

export const useReportesAgendaProduccion = (
  fechaInicio: string | null = null,
  fechaFin: string | null = null,
) => {
  const params: string[] = [];
  if (fechaInicio) params.push(`fecha_inicio=${fechaInicio}`);
  if (fechaFin) params.push(`fecha_fin=${fechaFin}`);
  const endpoint = params.length
    ? `${ENDPOINTS.REPORTES_AGENDA_PRODUCCION}?${params.join("&")}`
    : ENDPOINTS.REPORTES_AGENDA_PRODUCCION;
  return useData<any>(endpoint, `@panqueo/cache_rep_agenda_${fechaInicio || "default"}`, {
    initialData: {
      fecha_inicio: fechaInicio || null,
      fecha_fin: fechaFin || null,
      total_pedidos: 0,
      dias: [],
      insumos_consolidados: [],
    },
    transform: (d: any) => d,
  });
};
