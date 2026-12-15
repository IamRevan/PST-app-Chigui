import bcrypt from 'bcryptjs';
import prisma, { disconnectPrisma } from '../src/config/prisma';

const BCRYPT_ROUNDS = 12;
const PASSWORD_POR_DEFECTO = 'admin123';

const obtenerPassword = (): string => {
  const desdeEntorno = String(process.env.ADMIN_PASSWORD || '').trim();

  if (process.env.NODE_ENV === 'production' && !desdeEntorno) {
    throw new Error(
      'Define ADMIN_PASSWORD antes de sembrar usuarios en producción (las cuentas iniciales no pueden usar la contraseña por defecto).',
    );
  }

  if (!desdeEntorno) {
    console.warn('[seed] Usando contraseña por defecto "admin123"; cámbiala al iniciar sesión.');
  }

  return desdeEntorno || PASSWORD_POR_DEFECTO;
};

const addDays = (base: Date, days: number): Date => {
  const result = new Date(base);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
};

const toDateOnly = (date: Date): Date =>
  new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));

async function seedUsuarios(ahora: Date): Promise<void> {
  const hashedPassword = await bcrypt.hash(obtenerPassword(), BCRYPT_ROUNDS);
  const usuarios = [
    {
      nombre: 'Admin',
      apellido: 'PanQueo',
      email: 'admin@panqueo.com',
      telefono: '+58 412 000 0000',
      rol: 'admin' as const,
    },
    {
      nombre: 'Cocinero',
      apellido: 'Sprinkle',
      email: 'cocinero@panqueo.com',
      telefono: '+58 412 000 0001',
      rol: 'cocinero' as const,
    },
    {
      nombre: 'Vendedor',
      apellido: 'Capibara',
      email: 'vendedor@panqueo.com',
      telefono: '+58 412 000 0002',
      rol: 'vendedor' as const,
    },
  ];

  for (const u of usuarios) {
    await prisma.usuarios.upsert({
      where: { email: u.email },
      update: {},
      create: {
        nombre: u.nombre,
        apellido: u.apellido,
        email: u.email,
        telefono: u.telefono,
        password: hashedPassword,
        rol: u.rol,
        activo: true,
        email_verificado_at: ahora,
        password_changed_at: ahora,
        created_at: ahora,
        updated_at: ahora,
      },
    });
  }
}

async function seedProveedores(ahora: Date): Promise<Map<string, number>> {
  const proveedores = [
    {
      nombre: 'Distribuidora Central C.A.',
      contacto: 'Carlos Mendoza',
      telefono: '+58 212 555 0101',
      direccion: 'Av. Principal, Zona Industrial, Caracas',
    },
    {
      nombre: 'Productos La Pastora',
      contacto: 'María Fernández',
      telefono: '+58 241 555 0202',
      direccion: 'Calle 5, Valencia, Edo. Carabobo',
    },
    {
      nombre: 'Importadora Los Andes',
      contacto: 'José Rivas',
      telefono: '+58 274 555 0303',
      direccion: 'Av. Bolívar, Mérida',
    },
  ];

  const mapa = new Map<string, number>();
  for (const p of proveedores) {
    const existente = await prisma.proveedores.findFirst({ where: { nombre: p.nombre } });
    if (existente) {
      mapa.set(p.nombre, existente.id_proveedor);
    } else {
      const creado = await prisma.proveedores.create({
        data: {
          ...p,
          created_at: ahora,
          updated_at: ahora,
        },
      });
      mapa.set(p.nombre, creado.id_proveedor);
    }
  }
  return mapa;
}

async function seedIngredientes(
  ahora: Date,
  proveedoresMap: Map<string, number>,
): Promise<Map<string, number>> {
  const prov1 = proveedoresMap.get('Distribuidora Central C.A.') ?? null;
  const prov2 = proveedoresMap.get('Productos La Pastora') ?? null;
  const prov3 = proveedoresMap.get('Importadora Los Andes') ?? null;

  const ingredientes = [
    { nombre_ing: 'Harina de Trigo 0000', stock_minimo: 10.0, unidad_medida: 'kg', id_proveedor: prov1, categoria: 'Harinas' },
    { nombre_ing: 'Azúcar Refinada', stock_minimo: 15.0, unidad_medida: 'kg', id_proveedor: prov1, categoria: 'Endulzantes' },
    { nombre_ing: 'Leche Entera', stock_minimo: 10.0, unidad_medida: 'L', id_proveedor: prov2, categoria: 'Lácteos' },
    { nombre_ing: 'Mantequilla sin Sal', stock_minimo: 5.0, unidad_medida: 'kg', id_proveedor: prov2, categoria: 'Lácteos' },
    { nombre_ing: 'Huevos de Campo', stock_minimo: 50.0, unidad_medida: 'unidades', id_proveedor: prov2, categoria: 'Huevos' },
    { nombre_ing: 'Chocolate Oscuro 70%', stock_minimo: 3.0, unidad_medida: 'kg', id_proveedor: prov3, categoria: 'Chocolates' },
    { nombre_ing: 'Esencia de Vainilla', stock_minimo: 1.0, unidad_medida: 'L', id_proveedor: prov3, categoria: 'Esencias' },
    { nombre_ing: 'Polvo de Hornear', stock_minimo: 2.0, unidad_medida: 'kg', id_proveedor: prov1, categoria: 'Levaduras' },
  ];

  const mapa = new Map<string, number>();
  for (const ing of ingredientes) {
    const row = await prisma.ingredientes.upsert({
      where: { nombre_ing: ing.nombre_ing },
      update: {},
      create: {
        ...ing,
        created_at: ahora,
        updated_at: ahora,
      },
    });
    mapa.set(ing.nombre_ing, row.id_ingrediente);
  }
  return mapa;
}

async function seedRecetas(ahora: Date): Promise<Map<string, number>> {
  const recetas = [
    {
      nombre_receta: 'Pastel de Tres Leches',
      instrucciones:
        '1. Batir claras a punto de nieve. 2. Mezclar yemas con azúcar. 3. Incorporar harina tamizada. 4. Hornear a 180°C por 35 min. 5. Bañar con mezcla de tres leches. 6. Refrigerar por 4 horas.',
      rendimiento: '1 pastel (12 porciones)',
      precio_sugerido: 25.0,
    },
    {
      nombre_receta: 'Galletas de Chocolate',
      instrucciones:
        '1. Batir mantequilla con azúcar. 2. Agregar huevo y vainilla. 3. Incorporar harina y chocolate. 4. Formar bolitas y hornear 15 min a 180°C.',
      rendimiento: '24 galletas',
      precio_sugerido: 8.0,
    },
    {
      nombre_receta: 'Pan de Mantequilla',
      instrucciones:
        '1. Disolver levadura en leche tibia. 2. Mezclar harina, mantequilla, huevo. 3. Amasar 10 min. 4. Dejar reposar 1 hora. 5. Hornear 25 min a 190°C.',
      rendimiento: '2 panes grandes',
      precio_sugerido: 6.0,
    },
  ];

  const mapa = new Map<string, number>();
  for (const r of recetas) {
    const row = await prisma.recetas.upsert({
      where: { nombre_receta: r.nombre_receta },
      update: {},
      create: {
        ...r,
        created_at: ahora,
        updated_at: ahora,
      },
    });
    mapa.set(r.nombre_receta, row.id_receta);
  }
  return mapa;
}

async function seedRecetaIngredientes(
  ahora: Date,
  recetasMap: Map<string, number>,
  ingredientesMap: Map<string, number>,
): Promise<void> {
  const lineas: Array<{ receta: string; ingrediente: string; cantidad: number }> = [
    { receta: 'Pastel de Tres Leches', ingrediente: 'Harina de Trigo 0000', cantidad: 0.5 },
    { receta: 'Pastel de Tres Leches', ingrediente: 'Azúcar Refinada', cantidad: 0.4 },
    { receta: 'Pastel de Tres Leches', ingrediente: 'Leche Entera', cantidad: 0.75 },
    { receta: 'Pastel de Tres Leches', ingrediente: 'Huevos de Campo', cantidad: 4.0 },
    { receta: 'Pastel de Tres Leches', ingrediente: 'Esencia de Vainilla', cantidad: 0.01 },

    { receta: 'Galletas de Chocolate', ingrediente: 'Harina de Trigo 0000', cantidad: 0.3 },
    { receta: 'Galletas de Chocolate', ingrediente: 'Azúcar Refinada', cantidad: 0.2 },
    { receta: 'Galletas de Chocolate', ingrediente: 'Mantequilla sin Sal', cantidad: 0.15 },
    { receta: 'Galletas de Chocolate', ingrediente: 'Huevos de Campo', cantidad: 1.0 },
    { receta: 'Galletas de Chocolate', ingrediente: 'Chocolate Oscuro 70%', cantidad: 0.2 },

    { receta: 'Pan de Mantequilla', ingrediente: 'Harina de Trigo 0000', cantidad: 0.5 },
    { receta: 'Pan de Mantequilla', ingrediente: 'Azúcar Refinada', cantidad: 0.05 },
    { receta: 'Pan de Mantequilla', ingrediente: 'Leche Entera', cantidad: 0.2 },
    { receta: 'Pan de Mantequilla', ingrediente: 'Mantequilla sin Sal', cantidad: 0.1 },
    { receta: 'Pan de Mantequilla', ingrediente: 'Huevos de Campo', cantidad: 1.0 },
  ];

  for (const linea of lineas) {
    const idReceta = recetasMap.get(linea.receta);
    const idIngrediente = ingredientesMap.get(linea.ingrediente);
    if (!idReceta || !idIngrediente) continue;

    await prisma.receta_ingredientes.upsert({
      where: {
        id_receta_id_ingrediente: {
          id_receta: idReceta,
          id_ingrediente: idIngrediente,
        },
      },
      update: {},
      create: {
        id_receta: idReceta,
        id_ingrediente: idIngrediente,
        cantidad_requerida: linea.cantidad,
        created_at: ahora,
        updated_at: ahora,
      },
    });
  }
}

async function seedClientes(ahora: Date): Promise<Map<string, number>> {
  const clientes = [
    {
      nombre: 'María',
      apellido: 'García',
      cedula: 'V12345678',
      telefono: '+58 412 123 4567',
      direccion: 'Av. Principal, Edif. 5, Caracas',
      puntos_fidelidad: 120,
    },
    {
      nombre: 'Juan',
      apellido: 'Pérez',
      cedula: 'V23456789',
      telefono: '+58 414 765 4321',
      direccion: 'Calle Sucre #45, Los Teques',
      puntos_fidelidad: 45,
    },
    {
      nombre: 'Ana',
      apellido: 'Martínez',
      cedula: 'V34567890',
      telefono: '+58 426 998 8776',
      direccion: 'Urb. Las Flores, Casa 12, Caracas',
      puntos_fidelidad: 280,
    },
  ];

  const mapa = new Map<string, number>();
  for (const c of clientes) {
    const row = await prisma.clientes.upsert({
      where: { cedula: c.cedula },
      update: {},
      create: {
        ...c,
        created_at: ahora,
        updated_at: ahora,
      },
    });
    mapa.set(c.cedula, row.id_cliente);
  }
  return mapa;
}

async function seedLotes(ahora: Date, ingredientesMap: Map<string, number>): Promise<void> {
  if ((await prisma.lotes_ingredientes.count()) > 0) return;

  const today = toDateOnly(ahora);
  const lotes = [
    { ing: 'Harina de Trigo 0000', actual: 25.0, inicial: 50.0, inDelta: -30, vencDelta: 120, precio: 1.5, moneda: 'Bs' as const },
    { ing: 'Azúcar Refinada', actual: 30.0, inicial: 40.0, inDelta: -20, vencDelta: 180, precio: 0.9, moneda: 'Bs' as const },
    { ing: 'Leche Entera', actual: 15.0, inicial: 20.0, inDelta: -10, vencDelta: 5, precio: 2.0, moneda: 'Bs' as const },
    { ing: 'Mantequilla sin Sal', actual: 8.0, inicial: 10.0, inDelta: -15, vencDelta: 60, precio: 4.5, moneda: 'Bs' as const },
    { ing: 'Huevos de Campo', actual: 120.0, inicial: 200.0, inDelta: -7, vencDelta: 20, precio: 0.25, moneda: 'Bs' as const },
    { ing: 'Chocolate Oscuro 70%', actual: 5.0, inicial: 8.0, inDelta: -60, vencDelta: 240, precio: 8.0, moneda: 'USD' as const },
  ];

  const data = lotes
    .map((l) => {
      const idIngrediente = ingredientesMap.get(l.ing);
      if (!idIngrediente) return null;
      return {
        id_ingrediente: idIngrediente,
        cantidad_actual: l.actual,
        cantidad_inicial: l.inicial,
        fecha_ingreso: addDays(today, l.inDelta),
        fecha_venc: addDays(today, l.vencDelta),
        precio_compra_unitario: l.precio,
        moneda: l.moneda,
        created_at: ahora,
        updated_at: ahora,
      };
    })
    .filter((item): item is NonNullable<typeof item> => item !== null);

  if (data.length > 0) {
    await prisma.lotes_ingredientes.createMany({ data });
  }
}

async function seedPedidos(
  ahora: Date,
  clientesMap: Map<string, number>,
  recetasMap: Map<string, number>,
): Promise<void> {
  if ((await prisma.pedidos.count()) > 0) return;

  const today = toDateOnly(ahora);
  const c1 = clientesMap.get('V12345678');
  const c2 = clientesMap.get('V23456789');
  const c3 = clientesMap.get('V34567890');
  const r1 = recetasMap.get('Pastel de Tres Leches');
  const r2 = recetasMap.get('Galletas de Chocolate');
  const r3 = recetasMap.get('Pan de Mantequilla');

  if (!c1 || !c2 || !c3 || !r1 || !r2 || !r3) return;

  await prisma.pedidos.createMany({
    data: [
      {
        id_cliente: c1,
        id_receta: r1,
        fecha_pedido: addDays(today, -2),
        fecha_entrega: addDays(today, 1),
        costo_total: 25.0,
        monto_abonado: 10.0,
        estado_pago: 'Abonado',
        estado_entrega: 'En_Cocina',
        es_delivery: false,
        observaciones: 'Sin chantilly',
        created_at: ahora,
        updated_at: ahora,
      },
      {
        id_cliente: c2,
        id_receta: r2,
        fecha_pedido: addDays(today, -1),
        fecha_entrega: today,
        costo_total: 8.0,
        monto_abonado: 8.0,
        estado_pago: 'Pagado',
        estado_entrega: 'Listo',
        es_delivery: true,
        direccion_delivery: 'Calle Sucre #45, Los Teques',
        observaciones: null,
        created_at: ahora,
        updated_at: ahora,
      },
      {
        id_cliente: c3,
        id_receta: r3,
        fecha_pedido: today,
        fecha_entrega: addDays(today, 3),
        costo_total: 6.0,
        monto_abonado: 0.0,
        estado_pago: 'Pendiente',
        estado_entrega: 'Por_Preparar',
        es_delivery: false,
        observaciones: null,
        created_at: ahora,
        updated_at: ahora,
      },
    ],
  });
}

async function seedTasasCambio(ahora: Date): Promise<void> {
  if ((await prisma.historial_tasa_cambio.count()) > 0) return;

  const today = toDateOnly(ahora);
  await prisma.historial_tasa_cambio.createMany({
    data: [
      {
        fecha_registro: addDays(today, -7),
        valor_bs_por_usd: 36.5,
        fuente_referencia: 'BCV',
        created_at: ahora,
        updated_at: ahora,
      },
      {
        fecha_registro: addDays(today, -2),
        valor_bs_por_usd: 38.2,
        fuente_referencia: 'BCV',
        created_at: ahora,
        updated_at: ahora,
      },
      {
        fecha_registro: today,
        valor_bs_por_usd: 40.0,
        fuente_referencia: 'BCV',
        created_at: ahora,
        updated_at: ahora,
      },
    ],
  });
}

async function main(): Promise<void> {
  const ahora = new Date();
  await seedUsuarios(ahora);
  const proveedoresMap = await seedProveedores(ahora);
  const ingredientesMap = await seedIngredientes(ahora, proveedoresMap);
  const recetasMap = await seedRecetas(ahora);
  await seedRecetaIngredientes(ahora, recetasMap, ingredientesMap);
  const clientesMap = await seedClientes(ahora);
  await seedLotes(ahora, ingredientesMap);
  await seedPedidos(ahora, clientesMap, recetasMap);
  await seedTasasCambio(ahora);
  console.log('[seed] Datos iniciales de PanQueo verificados/sembrados correctamente.');
}

main()
  .catch((err) => {
    console.error('[seed] Error ejecutando seed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectPrisma();
  });
