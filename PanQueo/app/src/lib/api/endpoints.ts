export type EntityId = string | number;

export const ENDPOINTS = {
  // Auth
  LOGIN: "/api/auth/login",
  REGISTER: "/api/auth/register",
  RESET_PASSWORD: "/api/auth/solicitar-recuperacion",
  PERFIL: "/api/auth/perfil",

  // Seguridad de la cuenta
  MFA_ESTADO: "/api/auth/mfa/estado",
  MFA_INICIAR: "/api/auth/mfa/iniciar",
  MFA_ACTIVAR: "/api/auth/mfa/activar",
  MFA_DESACTIVAR: "/api/auth/mfa/desactivar",
  CAMBIAR_PASSWORD: "/api/auth/cambiar-password",
  SESIONES: "/api/auth/sesiones",
  SESION_BY_ID: (id: EntityId) => `/api/auth/sesiones/${id}`,
  EVENTOS: "/api/auth/eventos",
  LOGOUT: "/api/auth/logout",
  LOGOUT_TODOS: "/api/auth/logout-todos",

  // Administración de usuarios (roles y cuentas)
  ADMIN_USUARIOS: "/api/admin/usuarios",
  ADMIN_USUARIO_ROL: (id: EntityId) => `/api/admin/usuarios/${id}/rol`,
  ADMIN_USUARIO_ESTADO: (id: EntityId) => `/api/admin/usuarios/${id}/estado`,

  // Clients
  CLIENTES: "/api/clientes",
  CLIENTE_BY_ID: (id: EntityId) => `/api/clientes/${id}`,
  CLIENTE_HISTORIAL: (id: EntityId) => `/api/clientes/${id}/historial`,

  // Orders
  PEDIDOS: "/api/pedidos",
  PEDIDOS_VALIDAR_STOCK: "/api/pedidos/validar-stock",
  PEDIDOS_ENTREGADOS: "/api/pedidos?estado_entrega=Entregado&limit=200",
  PEDIDO_BY_ID: (id: EntityId) => `/api/pedidos/${id}`,
  PEDIDO_ESTADO: (id: EntityId) => `/api/pedidos/${id}/estado`,
  PEDIDO_PAGOS: (id: EntityId) => `/api/pedidos/${id}/pagos`,
  PEDIDO_CANCELAR: (id: EntityId) => `/api/pedidos/${id}/cancelar`,

  // Inventory
  INVENTARIO: "/api/inventario/ingredientes",
  INVENTARIO_BY_ID: (id: EntityId) => `/api/inventario/ingredientes/${id}`,
  INVENTARIO_ALERTAS: "/api/inventario/alertas",
  LOTES: "/api/inventario/lotes",
  AJUSTE_INVENTARIO: "/api/inventario/ajuste",
  INVENTARIO_MOVIMIENTOS: "/api/inventario/movimientos",

  // Proveedores
  PROVEEDORES: "/api/proveedores",

  // Reportes
  REPORTES_PRODUCCION: "/api/reportes/produccion",
  REPORTES_MERMAS: "/api/reportes/mermas",
  REPORTES_TRAZABILIDAD: "/api/reportes/trazabilidad",
  REPORTES_BALANCE: "/api/reportes/balance-pedidos",
  REPORTES_CIERRE_CAJA: "/api/reportes/cierre-caja",
  REPORTES_AGENDA_PRODUCCION: "/api/reportes/agenda-produccion",

  // Recipes
  RECETAS: "/api/recetas",
  RECETA_BY_ID: (id: EntityId) => `/api/recetas/${id}`,
  RECETA_SIMULAR_COSTO: (id: EntityId) => `/api/recetas/${id}/simular-costo`,
  RECETA_VERIFICAR_STOCK: (id: EntityId) => `/api/recetas/${id}/verificar-stock`,

  // Shopping Lists
  LISTAS_COMPRAS: "/api/compras/listas",
  LISTA_COMPRA_BY_ID: (id: EntityId) => `/api/compras/listas/${id}`,
  LISTA_COMPRA_COMPLETAR: (id: EntityId) => `/api/compras/listas/${id}/completar`,

  // Exchange Rates
  TASAS_ACTUAL: "/api/finanzas/tasas/actual",
  TASAS_SINCRONIZAR: "/api/finanzas/tasas/sincronizar",
  TASAS: "/api/finanzas/tasas",

  // Assistant
  PREDICCION_COMPRA: "/api/asistente/prediccion-compra",
  SUGERENCIAS_PRECIOS: "/api/asistente/sugerencias-precios",
  ANOMALIAS: "/api/asistente/anomalias",

  // Health check
  HEALTH: "/api/health",
} as const;
