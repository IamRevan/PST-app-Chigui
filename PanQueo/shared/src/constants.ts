export const ROLES = ['admin', 'desarrollador', 'cocinero', 'vendedor'] as const;
export type RolUsuario = (typeof ROLES)[number];
export const ROLES_SET: ReadonlySet<string> = new Set(ROLES);

export const MONEDAS_PAGO = ['USD', 'Bs', 'EUR'] as const;
export type MonedaPago = (typeof MONEDAS_PAGO)[number];
export const MONEDAS_PAGO_SET: ReadonlySet<string> = new Set(MONEDAS_PAGO);

export const MONEDAS_LOTE = ['Bs', 'USD'] as const;
export type MonedaLote = (typeof MONEDAS_LOTE)[number];

export const ESTADOS_ENTREGA = ['Por Preparar', 'En Cocina', 'Listo', 'Entregado'] as const;
export type EstadoEntrega = (typeof ESTADOS_ENTREGA)[number];

export const ESTADOS_ENTREGA_CON_CANCELADO = [
  'Por Preparar',
  'En Cocina',
  'Listo',
  'Entregado',
  'Cancelado',
] as const;
export type EstadoEntregaConCancelado = (typeof ESTADOS_ENTREGA_CON_CANCELADO)[number];

export const ESTADOS_PAGO = ['Pendiente', 'Abonado', 'Pagado'] as const;
export type EstadoPago = (typeof ESTADOS_PAGO)[number];

export const ESTADOS_LISTA_COMPRA = ['Borrador', 'En Progreso', 'En_Progreso', 'Completada'] as const;
export type EstadoListaCompra = (typeof ESTADOS_LISTA_COMPRA)[number];

export const TRANSICIONES_ENTREGA_VALIDAS: Readonly<Record<EstadoEntrega, EstadoEntrega | null>> = {
  'Por Preparar': 'En Cocina',
  'En Cocina': 'Listo',
  Listo: 'Entregado',
  Entregado: null,
};

export const TRANSICIONES_ENTREGA_POR_ROL: Readonly<
  Record<RolUsuario, Partial<Record<EstadoEntrega, readonly EstadoEntrega[]>>>
> = {
  admin: {
    'Por Preparar': ['En Cocina'],
    'En Cocina': ['Listo'],
    Listo: ['Entregado'],
  },
  desarrollador: {
    'Por Preparar': ['En Cocina'],
    'En Cocina': ['Listo'],
    Listo: ['Entregado'],
  },
  cocinero: {
    'Por Preparar': ['En Cocina'],
    'En Cocina': ['Listo'],
  },
  vendedor: {
    Listo: ['Entregado'],
  },
};

export function getSiguienteEstadoEntrega(actual: string): EstadoEntrega | null {
  return TRANSICIONES_ENTREGA_VALIDAS[actual as EstadoEntrega] ?? null;
}

export function puedeTransicionarEstadoEntrega(
  rol: string | null | undefined,
  actual: string,
  destino: string,
): boolean {
  if (!rol || !ROLES_SET.has(rol)) return false;
  const permitidas = TRANSICIONES_ENTREGA_POR_ROL[rol as RolUsuario]?.[actual as EstadoEntrega];
  return Array.isArray(permitidas) && permitidas.includes(destino as EstadoEntrega);
}

export function puedeModificarPago(rol: string | null | undefined): boolean {
  if (!rol || !ROLES_SET.has(rol)) return false;
  return rol !== 'cocinero';
}
