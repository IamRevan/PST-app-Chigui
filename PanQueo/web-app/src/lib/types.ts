export type UserRole = 'admin' | 'desarrollador' | 'cocinero' | 'vendedor';

export interface User {
  id: number;
  nombre: string;
  apellido?: string;
  email: string;
  telefono?: string | null;
  rol: UserRole;
  activo?: boolean;
  email_verificado?: boolean;
  mfa_habilitado?: boolean;
  createdAt?: string;
  creado_at?: string;
}

export interface TasaCambio {
  id_tasa?: number;
  valor_bs_por_usd: number | string | null;
  valor_bs_por_eur: number | string | null;
  fecha_registro?: string;
  fecha_valor?: string;
  fuente_referencia?: string;
  sincronizado_en?: string | null;
  automatico?: boolean;
}

export interface Cliente {
  id_cliente: number;
  nombre: string;
  apellido?: string;
  cedula?: string;
  telefono?: string | null;
  direccion?: string | null;
}

export interface Ingrediente {
  id_ingrediente: number;
  nombre_ing: string;
  unidad_medida: string;
  stock_actual?: number | string;
  stock_minimo?: number | string;
  categoria?: string | null;
  LoteIngredientes?: LoteIngrediente[];
}

export interface LoteIngrediente {
  id_lote: number;
  id_ingrediente: number;
  cantidad_actual: number | string;
  cantidad_inicial?: number | string;
  fecha_ingreso?: string;
  fecha_venc?: string | null;
  precio_compra_unitario?: number | string | null;
  moneda?: string;
  Ingrediente?: Partial<Ingrediente>;
}

export interface MovimientoInventario {
  id_movimiento?: number;
  tipo: string;
  cantidad_delta: number | string;
  stock_resultante?: number | string | null;
  motivo?: string | null;
  created_at?: string;
  createdAt?: string;
  Usuario?: { nombre?: string; apellido?: string } | null;
}

export interface AlertaVencimiento {
  id_lote: number;
  id_ingrediente?: number;
  cantidad?: number | string;
  diasRestantes?: number;
  fechaVencimiento?: string;
  ingrediente?: {
    id_ingrediente?: number;
    nombre_ing?: string;
    unidad_medida?: string;
  } | string;
}

export interface AlertasResponse {
  proximosAVencer?: AlertaVencimiento[];
  stockBajo?: Ingrediente[];
  totalAlertas?: number;
}

export interface RecetaIngrediente {
  id_ingrediente: number;
  cantidad_requerida: number | string;
  Ingrediente?: Partial<Ingrediente> & { nombre?: string };
  nombre_ing?: string;
  unidad_medida?: string;
}

export interface Receta {
  id_receta: number;
  nombre_receta: string;
  instrucciones?: string | null;
  rendimiento?: string | number | null;
  precio_sugerido?: number | string | null;
  RecetaIngredientes?: RecetaIngrediente[];
  Ingredientes?: RecetaIngrediente[];
}

export interface DetallePedido {
  id_detalle?: number;
  id_receta: number;
  cantidad: number | string;
  precio_unitario?: number | string | null;
  Receta?: Partial<Receta>;
}

export interface PagoPedido {
  id_pago?: number;
  id_pedido?: number;
  monto_usd: number | string;
  monto_original?: number | string;
  moneda?: string;
  metodo_pago?: string;
  referencia?: string | null;
  observaciones?: string | null;
  fecha_pago?: string;
  Usuario?: { nombre?: string; apellido?: string } | null;
  Pedido?: { id_pedido?: number } | null;
}

export interface Pedido {
  id_pedido: number;
  id_cliente?: number;
  fecha_pedido?: string;
  fecha_entrega?: string | null;
  estado_entrega: 'Por Preparar' | 'En Cocina' | 'Listo' | 'Entregado' | 'Cancelado' | string;
  estado_pago: 'Pendiente' | 'Abonado' | 'Pagado' | string;
  costo_total: number | string;
  monto_abonado?: number | string;
  notas?: string | null;
  createdAt?: string;
  Cliente?: Partial<Cliente> | null;
  DetallePedidos?: DetallePedido[];
  detalle?: DetallePedido[];
}

export interface DetalleListaCompra {
  id_detalle_lista?: number;
  id_ingrediente: number;
  cantidad_sugerida: number | string;
  cantidad_comprada?: number | string;
  precio_estimado_unitario?: number | string | null;
  Ingrediente?: Partial<Ingrediente>;
}

export interface ListaCompra {
  id_lista: number;
  estado_lista: string;
  fecha_creacion?: string;
  observaciones?: string | null;
  DetalleListaCompras?: DetalleListaCompra[];
}

export interface SessionInfo {
  id: string;
  ip?: string | null;
  user_agent?: string | null;
  creada_at?: string;
  expira_at?: string;
  actual?: boolean;
}

export interface AuthEventInfo {
  id?: number;
  tipo: string;
  exito: boolean;
  ip?: string | null;
  created_at?: string;
}

export type AppTab =
  | 'dashboard'
  | 'orders'
  | 'inventory'
  | 'clients'
  | 'productos'
  | 'compras'
  | 'reportes'
  | 'calculadora'
  | 'notificaciones'
  | 'profile'
  | 'usuarios';
