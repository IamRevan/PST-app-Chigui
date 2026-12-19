import { z } from 'zod';
import {
  ESTADOS_ENTREGA,
  ESTADOS_LISTA_COMPRA,
  ESTADOS_PAGO,
  MONEDAS_LOTE,
  MONEDAS_PAGO,
  ROLES,
} from './constants';

const optionalNullableString = z.string().trim().nullish();

const optionalNullableEmail = z
  .string()
  .trim()
  .email('Correo electrónico inválido')
  .or(z.literal(''))
  .nullish();

const emptyToNullNumber = (schema: z.ZodType<number>) =>
  z.preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  }, schema.nullable().optional());

const emptyToUndefinedNumber = (schema: z.ZodType<number>) =>
  z.preprocess((val) => {
    if (val === undefined || val === null || val === '') return undefined;
    return val;
  }, schema.optional());

export const isValidDateInput = (value: string): boolean => {
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T00:00:00Z`);
    return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === trimmed;
  }
  return !Number.isNaN(new Date(trimmed).getTime());
};

const dateStringSchema = (requiredMsg: string, invalidMsg = 'Fecha inválida') =>
  z
    .string({ error: requiredMsg })
    .trim()
    .min(1, requiredMsg)
    .refine(isValidDateInput, invalidMsg);

const optionalNullableDateString = z
  .preprocess((val) => {
    if (val === undefined) return undefined;
    if (val === null || val === '') return null;
    return val;
  }, z.string().trim().refine(isValidDateInput, 'Fecha inválida').nullable().optional());

export const idParamSchema = z.object({
  id: z.coerce.number().int('ID inválido').positive('ID inválido'),
});
export type IdParamInput = z.infer<typeof idParamSchema>;

// ==================== PROVEEDORES ====================
export const proveedorCreateSchema = z.object({
  nombre: z
    .string({ error: 'El nombre del proveedor es requerido' })
    .trim()
    .min(1, 'El nombre del proveedor es requerido'),
  contacto: optionalNullableString,
  telefono: optionalNullableString,
  direccion: optionalNullableString,
  correo: optionalNullableEmail,
  email: optionalNullableEmail,
});
export type ProveedorCreateInput = z.infer<typeof proveedorCreateSchema>;
export const proveedorInputSchema = proveedorCreateSchema;
export type ProveedorInput = ProveedorCreateInput;

export const proveedorUpdateSchema = proveedorCreateSchema.partial();
export type ProveedorUpdateInput = z.infer<typeof proveedorUpdateSchema>;

// ==================== CLIENTES ====================
export const clienteCreateSchema = z.object({
  nombre: z
    .string({ error: 'El nombre del cliente es requerido' })
    .trim()
    .min(1, 'El nombre del cliente es requerido'),
  apellido: optionalNullableString,
  cedula: z
    .string({ error: 'La cédula es requerida' })
    .trim()
    .min(1, 'La cédula es requerida'),
  telefono: optionalNullableString,
  direccion: optionalNullableString,
  correo: optionalNullableEmail,
});
export type ClienteCreateInput = z.infer<typeof clienteCreateSchema>;
export const clienteInputSchema = clienteCreateSchema;
export type ClienteInput = ClienteCreateInput;

export const clienteUpdateSchema = clienteCreateSchema.partial();
export type ClienteUpdateInput = z.infer<typeof clienteUpdateSchema>;

// ==================== FINANZAS ====================
export const tasaCreateSchema = z.object({
  valor_bs_por_usd: z.coerce
    .number({ error: 'La tasa USD debe ser un número mayor a 0' })
    .positive('La tasa USD debe ser un número mayor a 0'),
  valor_bs_por_eur: emptyToNullNumber(
    z.coerce
      .number({ error: 'La tasa EUR debe ser un número mayor a 0' })
      .positive('La tasa EUR debe ser un número mayor a 0'),
  ),
  fuente_referencia: optionalNullableString,
});
export type TasaCreateInput = z.infer<typeof tasaCreateSchema>;
export const tasaInputSchema = tasaCreateSchema;
export type TasaInput = TasaCreateInput;

// ==================== INVENTARIO ====================
export const ingredienteCreateSchema = z.object({
  nombre_ing: z
    .string({ error: 'El nombre del ingrediente es requerido' })
    .trim()
    .min(1, 'El nombre del ingrediente es requerido'),
  unidad_medida: z
    .string({ error: 'La unidad de medida es requerida' })
    .trim()
    .min(1, 'La unidad de medida es requerida'),
  stock_minimo: emptyToUndefinedNumber(
    z.coerce
      .number({ error: 'El stock mínimo debe ser mayor o igual a cero' })
      .nonnegative('El stock mínimo debe ser mayor o igual a cero'),
  ),
  categoria: optionalNullableString,
  id_proveedor: emptyToNullNumber(
    z.coerce
      .number()
      .int('El proveedor debe ser un ID válido')
      .positive('El proveedor debe ser un ID válido'),
  ),
});
export type IngredienteCreateInput = z.infer<typeof ingredienteCreateSchema>;
export const ingredienteInputSchema = ingredienteCreateSchema;
export type IngredienteInput = IngredienteCreateInput;

export const ingredienteUpdateSchema = ingredienteCreateSchema.partial();
export type IngredienteUpdateInput = z.infer<typeof ingredienteUpdateSchema>;

export const loteCreateSchema = z.object({
  id_ingrediente: z.coerce
    .number({ error: 'El ingrediente es requerido' })
    .int('El ingrediente es requerido')
    .positive('El ingrediente es requerido'),
  cantidad_actual: z.coerce
    .number({ error: 'La cantidad inicial del lote debe ser mayor a cero' })
    .positive('La cantidad inicial del lote debe ser mayor a cero'),
  cantidad_inicial: emptyToUndefinedNumber(
    z.coerce.number().positive('La cantidad inicial del lote debe ser mayor a cero'),
  ),
  fecha_ingreso: dateStringSchema(
    'La fecha de ingreso es requerida',
    'La fecha de ingreso es inválida',
  ),
  fecha_venc: dateStringSchema(
    'La fecha de vencimiento es requerida',
    'La fecha de vencimiento es inválida',
  ),
  precio_compra_unitario: emptyToNullNumber(
    z.coerce
      .number({ error: 'El precio de compra unitario debe ser mayor o igual a cero' })
      .nonnegative('El precio de compra unitario debe ser mayor o igual a cero'),
  ),
  moneda: z.enum(MONEDAS_LOTE, { error: 'Moneda inválida (use Bs o USD)' }).optional(),
});
export type LoteCreateInput = z.infer<typeof loteCreateSchema>;
export const loteInputSchema = loteCreateSchema;
export type LoteInput = LoteCreateInput;

export const ajusteStockSchema = z.object({
  id_lote: z.coerce
    .number({ error: 'El lote es requerido' })
    .int('El lote es requerido')
    .positive('El lote es requerido'),
  nueva_cantidad: z.coerce
    .number({ error: 'La nueva cantidad debe ser un número mayor o igual a cero' })
    .nonnegative('La nueva cantidad debe ser un número mayor o igual a cero'),
  motivo: optionalNullableString,
});
export type AjusteStockInput = z.infer<typeof ajusteStockSchema>;

// ==================== RECETAS ====================
export const recetaIngredienteItemSchema = z.object({
  id_ingrediente: z.coerce
    .number({ error: 'Cada ingrediente debe tener un id_ingrediente válido' })
    .int('Cada ingrediente debe tener un id_ingrediente válido')
    .positive('Cada ingrediente debe tener un id_ingrediente válido'),
  cantidad_requerida: z.coerce
    .number({ error: 'La cantidad requerida de cada ingrediente debe ser mayor a cero' })
    .positive('La cantidad requerida de cada ingrediente debe ser mayor a cero'),
});
export type RecetaIngredienteItemInput = z.infer<typeof recetaIngredienteItemSchema>;

export const recetaCreateSchema = z.object({
  nombre_receta: z
    .string({ error: 'El nombre de la receta es requerido' })
    .trim()
    .min(1, 'El nombre de la receta es requerido'),
  instrucciones: optionalNullableString,
  rendimiento: z.preprocess(
    (val) => {
      if (val === undefined) return undefined;
      if (val === null) return null;
      return String(val).trim();
    },
    z.string().nullable().optional(),
  ),
  precio_sugerido: emptyToNullNumber(
    z.coerce
      .number({ error: 'El precio sugerido debe ser mayor o igual a cero' })
      .nonnegative('El precio sugerido debe ser mayor o igual a cero'),
  ),
  ingredientes: z.array(recetaIngredienteItemSchema).optional(),
});
export type RecetaCreateInput = z.infer<typeof recetaCreateSchema>;
export const recetaInputSchema = recetaCreateSchema;
export type RecetaInput = RecetaCreateInput;

export const recetaUpdateSchema = recetaCreateSchema.partial();
export type RecetaUpdateInput = z.infer<typeof recetaUpdateSchema>;

// ==================== PEDIDOS ====================
export const pedidoDetalleItemSchema = z.object({
  id_receta: z.coerce
    .number({ error: 'Cada detalle debe referenciar una receta válida' })
    .int('Cada detalle debe referenciar una receta válida')
    .positive('Cada detalle debe referenciar una receta válida'),
  cantidad: z.coerce
    .number({ error: 'Cada detalle debe tener una cantidad mayor a cero' })
    .positive('Cada detalle debe tener una cantidad mayor a cero'),
  precio_unitario: emptyToNullNumber(
    z.coerce
      .number({ error: 'El precio unitario de cada detalle debe ser mayor o igual a cero' })
      .nonnegative('El precio unitario de cada detalle debe ser mayor o igual a cero'),
  ),
});
export type PedidoDetalleItemInput = z.infer<typeof pedidoDetalleItemSchema>;

export const pedidoCreateSchema = z.object({
  id_cliente: z.coerce
    .number({ error: 'El ID del cliente es requerido' })
    .int('El ID del cliente es requerido')
    .positive('El ID del cliente es requerido'),
  fecha_entrega: dateStringSchema(
    'La fecha de entrega es requerida y debe ser válida',
    'La fecha de entrega es requerida y debe ser válida',
  ),
  detalles: z
    .array(pedidoDetalleItemSchema, { error: 'El pedido debe incluir al menos una receta' })
    .min(1, 'El pedido debe incluir al menos una receta'),
  costo_total: emptyToUndefinedNumber(
    z.coerce
      .number({ error: 'El costo total del pedido es inválido' })
      .nonnegative('El costo total del pedido es inválido'),
  ),
  estado_pago: z.enum(ESTADOS_PAGO, { error: 'Estado de pago inválido' }).optional(),
  monto_abonado: emptyToUndefinedNumber(
    z.coerce
      .number({ error: 'Monto de abono inválido' })
      .nonnegative('Monto de abono inválido'),
  ),
  es_delivery: z.boolean().optional(),
  direccion_delivery: optionalNullableString,
  observaciones: optionalNullableString,
  estado_entrega: z.string().trim().optional(),
});
export type PedidoCreateInput = z.infer<typeof pedidoCreateSchema>;
export const pedidoInputSchema = pedidoCreateSchema;
export type PedidoInput = PedidoCreateInput;

export const validarStockSchema = z
  .object({
    items: z
      .array(
        z.object({
          id_receta: z.coerce.number().int().positive('Cada item debe tener un id_receta válido'),
          cantidad: z.coerce.number().positive('Cada item debe tener una cantidad mayor a cero'),
        }),
      )
      .optional(),
    detalles: z
      .array(
        z.object({
          id_receta: z.coerce.number().int().positive('Cada item debe tener un id_receta válido'),
          cantidad: z.coerce.number().positive('Cada item debe tener una cantidad mayor a cero'),
        }),
      )
      .optional(),
  })
  .refine(
    (data) =>
      (Array.isArray(data.items) && data.items.length > 0) ||
      (Array.isArray(data.detalles) && data.detalles.length > 0),
    { message: 'Debe enviar un arreglo de items con id_receta y cantidad' },
  );
export type ValidarStockInput = z.infer<typeof validarStockSchema>;

export const pedidoEstadoSchema = z.object({
  estado_entrega: z
    .enum(ESTADOS_ENTREGA, {
      error: 'Estado de entrega inválido',
    })
    .optional(),
  estado_pago: z
    .enum(ESTADOS_PAGO, {
      error: 'Estado de pago inválido',
    })
    .optional(),
  monto_abonado: emptyToUndefinedNumber(
    z.coerce.number({ error: 'Monto de abono inválido' }).nonnegative('Monto de abono inválido'),
  ),
});
export type PedidoEstadoInput = z.infer<typeof pedidoEstadoSchema>;

export const pagoPedidoSchema = z.object({
  monto: z.coerce
    .number({ error: 'El monto debe ser mayor a cero' })
    .positive('El monto debe ser mayor a cero'),
  moneda: z
    .enum(MONEDAS_PAGO, { error: 'Moneda inválida (use USD, Bs o EUR)' })
    .optional()
    .default('USD'),
  metodo_pago: z
    .string({ error: 'El método de pago es requerido' })
    .trim()
    .min(1, 'El método de pago es requerido'),
  referencia: optionalNullableString,
  observaciones: optionalNullableString,
});
export type PagoPedidoInput = z.infer<typeof pagoPedidoSchema>;
export const pagoPedidoInputSchema = pagoPedidoSchema;

export const cancelarPedidoSchema = z.object({
  reintegrar_inventario: z.boolean().optional().default(true),
  motivo: optionalNullableString,
});
export type CancelarPedidoInput = z.infer<typeof cancelarPedidoSchema>;

// ==================== COMPRAS ====================
export const compraDetalleItemSchema = z.object({
  id_ingrediente: z.coerce
    .number({ error: 'Cada detalle debe tener un id_ingrediente válido' })
    .int('Cada detalle debe tener un id_ingrediente válido')
    .positive('Cada detalle debe tener un id_ingrediente válido'),
  cantidad_sugerida: z.coerce
    .number({ error: 'Cada detalle debe tener una cantidad sugerida mayor a cero' })
    .positive('Cada detalle debe tener una cantidad sugerida mayor a cero'),
  cantidad_comprada: emptyToNullNumber(
    z.coerce
      .number({ error: 'La cantidad comprada debe ser mayor o igual a cero' })
      .nonnegative('La cantidad comprada debe ser mayor o igual a cero'),
  ),
  precio_estimado_unitario: emptyToNullNumber(
    z.coerce
      .number({ error: 'El precio estimado unitario debe ser mayor o igual a cero' })
      .nonnegative('El precio estimado unitario debe ser mayor o igual a cero'),
  ),
});
export type CompraDetalleItemInput = z.infer<typeof compraDetalleItemSchema>;

export const compraCreateSchema = z.object({
  observaciones: optionalNullableString,
  fecha_creacion: optionalNullableDateString,
  estado_lista: z.enum(ESTADOS_LISTA_COMPRA).optional(),
  detalles: z.array(compraDetalleItemSchema).optional(),
});
export type CompraCreateInput = z.infer<typeof compraCreateSchema>;

export const compraUpdateSchema = z.object({
  estado_lista: z.string().trim().optional(),
  observaciones: optionalNullableString,
  detalles: z.array(compraDetalleItemSchema).optional(),
});
export type CompraUpdateInput = z.infer<typeof compraUpdateSchema>;

export const compraCompletarSchema = z.object({
  fecha_venc: optionalNullableDateString,
});
export type CompraCompletarInput = z.infer<typeof compraCompletarSchema>;

// ==================== AUTH & PERFIL ====================
export const loginSchema = z.object({
  email: z
    .string({ error: 'El correo es obligatorio' })
    .trim()
    .toLowerCase()
    .min(1, 'El correo es obligatorio')
    .email('Ingresa un correo electrónico válido.'),
  password: z
    .string({ error: 'La contraseña es obligatoria' })
    .min(1, 'La contraseña es obligatoria'),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const registerSchema = z.object({
  nombre: z
    .string({ error: 'El nombre es obligatorio' })
    .trim()
    .min(1, 'El nombre es obligatorio'),
  apellido: z
    .string({ error: 'El apellido es obligatorio' })
    .trim()
    .min(1, 'El apellido es obligatorio'),
  email: z
    .string({ error: 'El correo electrónico es obligatorio' })
    .trim()
    .toLowerCase()
    .min(1, 'El correo electrónico es obligatorio')
    .email('Ingresa un correo electrónico válido.'),
  telefono: z
    .string({ error: 'El teléfono es obligatorio' })
    .trim()
    .min(1, 'El teléfono es obligatorio'),
  password: z
    .string({ error: 'La contraseña es obligatoria' })
    .min(1, 'La contraseña es obligatoria'),
});
export type RegisterInput = z.infer<typeof registerSchema>;

export const perfilUpdateSchema = z.object({
  nombre: z
    .string({ error: 'El nombre es obligatorio' })
    .trim()
    .min(1, 'El nombre es obligatorio'),
  apellido: z
    .string({ error: 'El apellido es obligatorio' })
    .trim()
    .min(1, 'El apellido es obligatorio'),
  telefono: z
    .string({ error: 'El teléfono es obligatorio' })
    .trim()
    .min(1, 'El teléfono es obligatorio'),
});
export type PerfilUpdateInput = z.infer<typeof perfilUpdateSchema>;

export const cambiarPasswordSchema = z.object({
  password_actual: z
    .string({ error: 'La contraseña actual es obligatoria' })
    .min(1, 'La contraseña actual es obligatoria'),
  password_nueva: z
    .string({ error: 'La contraseña nueva es obligatoria' })
    .min(1, 'La contraseña nueva es obligatoria'),
});
export type CambiarPasswordInput = z.infer<typeof cambiarPasswordSchema>;

export const cambiarEmailSchema = z.object({
  password: z
    .string({ error: 'La contraseña es obligatoria' })
    .min(1, 'La contraseña es obligatoria'),
  email: z
    .string({ error: 'El correo electrónico es obligatorio' })
    .trim()
    .toLowerCase()
    .min(1, 'El correo electrónico es obligatorio')
    .email('Ingresa un correo electrónico válido.'),
});
export type CambiarEmailInput = z.infer<typeof cambiarEmailSchema>;

export const solicitarRecuperacionSchema = z.object({
  email: z
    .string({ error: 'Ingresa tu correo electrónico.' })
    .trim()
    .toLowerCase()
    .min(1, 'Ingresa tu correo electrónico.')
    .email('Ingresa un correo electrónico válido.'),
});
export type SolicitarRecuperacionInput = z.infer<typeof solicitarRecuperacionSchema>;

export const restablecerPasswordSchema = z.object({
  token: z
    .string({ error: 'El enlace no es válido o falta la nueva contraseña.' })
    .trim()
    .min(1, 'El enlace no es válido o falta la nueva contraseña.'),
  password: z
    .string({ error: 'La contraseña es obligatoria.' })
    .min(12, 'La contraseña debe tener al menos 12 caracteres.')
    .max(72, 'La contraseña no puede superar los 72 caracteres.'),
});
export type RestablecerPasswordInput = z.infer<typeof restablecerPasswordSchema>;

// ==================== USUARIOS (ADMIN) ====================
export const usuarioCreateSchema = z.object({
  nombre: z
    .string({ error: 'El nombre es obligatorio' })
    .trim()
    .min(1, 'El nombre es obligatorio'),
  apellido: z
    .string({ error: 'El apellido es obligatorio' })
    .trim()
    .min(1, 'El apellido es obligatorio'),
  email: z
    .string({ error: 'El correo electrónico es obligatorio' })
    .trim()
    .toLowerCase()
    .min(1, 'El correo electrónico es obligatorio')
    .email('Ingresa un correo electrónico válido.'),
  telefono: z
    .string({ error: 'El teléfono es obligatorio' })
    .trim()
    .min(1, 'El teléfono es obligatorio'),
  password: z
    .string({ error: 'La contraseña es obligatoria.' })
    .min(12, 'La contraseña debe tener al menos 12 caracteres.')
    .max(72, 'La contraseña no puede superar los 72 caracteres.'),
  rol: z
    .enum(ROLES, { error: `El rol debe ser uno de: ${ROLES.join(', ')}.` })
    .optional(),
  activo: z
    .boolean({ error: 'El campo "activo" debe ser true o false.' })
    .optional(),
});
export type UsuarioCreateInput = z.infer<typeof usuarioCreateSchema>;

export const usuarioUpdateSchema = usuarioCreateSchema.partial();
export type UsuarioUpdateInput = z.infer<typeof usuarioUpdateSchema>;
