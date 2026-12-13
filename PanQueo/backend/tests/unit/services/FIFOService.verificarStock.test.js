process.env.NODE_ENV = 'test';

const {
  sequelize, Ingrediente, Receta, RecetaIngrediente, LoteIngrediente,
} = require('../../../src/models');
const FIFOService = require('../../../src/services/FIFOService');

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const diasDesdeHoy = (delta) => {
  const d = new Date(`${hoyVET()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

const limpiarTablas = async () => {
  const tablas = Object.values(sequelize.models).map((m) => `"${m.getTableName()}"`).join(', ');
  await sequelize.query(`TRUNCATE TABLE ${tablas} RESTART IDENTITY CASCADE;`);
};

describe('FIFOService.verificarStockSuficiente y verificarStockMultiReceta (PostgreSQL)', () => {
  beforeAll(async () => {
    await sequelize.authenticate();
  });

  beforeEach(async () => {
    await limpiarTablas();
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test('debe retornar suficiente: true y detalles vacíos si la receta no tiene ingredientes', async () => {
    const res = await FIFOService.verificarStockSuficiente(999);
    expect(res).toEqual({
      suficiente: true,
      detalles: [],
    });
  });

  test('debe calcular correctamente el stock útil agrupado por ingrediente (excluyendo vencidos)', async () => {
    const receta = await Receta.create({ nombre_receta: 'Pan Casero' });
    const ing1 = await Ingrediente.create({ nombre_ing: 'Harina', unidad_medida: 'kg' });
    const ing2 = await Ingrediente.create({ nombre_ing: 'Azúcar', unidad_medida: 'kg' });

    await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing1.id_ingrediente, cantidad_requerida: 10.0 });
    await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing2.id_ingrediente, cantidad_requerida: 5.0 });

    await LoteIngrediente.create({
      id_ingrediente: ing1.id_ingrediente, cantidad_actual: 10.0, cantidad_inicial: 10.0,
      fecha_ingreso: diasDesdeHoy(-5), fecha_venc: diasDesdeHoy(30),
    });
    await LoteIngrediente.create({
      id_ingrediente: ing1.id_ingrediente, cantidad_actual: 5.0, cantidad_inicial: 5.0,
      fecha_ingreso: diasDesdeHoy(-3), fecha_venc: diasDesdeHoy(60),
    });
    // Lote vencido de Azúcar (10.0) no debe contarse; solo 2.0 vigentes
    await LoteIngrediente.create({
      id_ingrediente: ing2.id_ingrediente, cantidad_actual: 10.0, cantidad_inicial: 10.0,
      fecha_ingreso: diasDesdeHoy(-30), fecha_venc: diasDesdeHoy(-1),
    });
    await LoteIngrediente.create({
      id_ingrediente: ing2.id_ingrediente, cantidad_actual: 2.0, cantidad_inicial: 2.0,
      fecha_ingreso: diasDesdeHoy(-2), fecha_venc: diasDesdeHoy(40),
    });

    const res = await FIFOService.verificarStockSuficiente(receta.id_receta);

    expect(res.suficiente).toBe(false);
    expect(res.detalles).toHaveLength(2);
    expect(res.detalles).toEqual(expect.arrayContaining([
      { ingrediente: 'Harina', requerido: 10.0, disponible: 15.0, suficiente: true },
      { ingrediente: 'Azúcar', requerido: 5.0, disponible: 2.0, suficiente: false },
    ]));
  });

  test('debe evaluar disponible en 0 si un ingrediente de la receta no tiene lotes', async () => {
    const receta = await Receta.create({ nombre_receta: 'Pan Salado' });
    const ing1 = await Ingrediente.create({ nombre_ing: 'Sal', unidad_medida: 'kg' });
    await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing1.id_ingrediente, cantidad_requerida: 1.0 });

    const res = await FIFOService.verificarStockSuficiente(receta.id_receta);

    expect(res.suficiente).toBe(false);
    expect(res.detalles[0]).toEqual({
      ingrediente: 'Sal',
      requerido: 1.0,
      disponible: 0,
      suficiente: false,
    });
  });

  test('verificarStockMultiReceta acumula ingredientes compartidos entre múltiples recetas', async () => {
    const harina = await Ingrediente.create({ nombre_ing: 'Harina', unidad_medida: 'Kg' });
    const r1 = await Receta.create({ nombre_receta: 'Torta Vainilla' });
    const r2 = await Receta.create({ nombre_receta: 'Cupcakes' });

    await RecetaIngrediente.create({ id_receta: r1.id_receta, id_ingrediente: harina.id_ingrediente, cantidad_requerida: 3 });
    await RecetaIngrediente.create({ id_receta: r2.id_receta, id_ingrediente: harina.id_ingrediente, cantidad_requerida: 2 });

    // Stock útil: 8 Kg (cubre cada receta por separado, pero 2*3 + 2*2 = 10 Kg > 8 Kg!)
    await LoteIngrediente.create({
      id_ingrediente: harina.id_ingrediente, cantidad_actual: 8, cantidad_inicial: 8,
      fecha_ingreso: diasDesdeHoy(-2), fecha_venc: diasDesdeHoy(30),
    });

    const res = await FIFOService.verificarStockMultiReceta([
      { id_receta: r1.id_receta, cantidad: 2 },
      { id_receta: r2.id_receta, cantidad: 2 },
    ]);

    expect(res.suficiente).toBe(false);
    expect(res.detalles).toHaveLength(1);
    expect(res.detalles[0]).toMatchObject({
      ingrediente: 'Harina',
      requerido: 10,
      disponible: 8,
      suficiente: false,
    });
  });
});
