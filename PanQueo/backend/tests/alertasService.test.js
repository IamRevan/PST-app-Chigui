process.env.NODE_ENV = 'test';

const { sequelize, Ingrediente, LoteIngrediente } = require('../src/models');
const AlertasService = require('../src/services/AlertasService');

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

describe('AlertasService - getStockBajo y getAlertasVencimiento (PostgreSQL)', () => {
  beforeAll(async () => {
    await sequelize.authenticate();
    await limpiarTablas();

    // 1. "Harina": stock_minimo 20, lotes vigentes 15 + vencido 50 -> stockActual útil = 15 -> stockBajo
    await Ingrediente.create({ id_ingrediente: 1, nombre_ing: 'Harina', stock_minimo: 20, unidad_medida: 'Kg' });
    await LoteIngrediente.create({ id_ingrediente: 1, cantidad_actual: 10, cantidad_inicial: 10, fecha_ingreso: diasDesdeHoy(-10), fecha_venc: diasDesdeHoy(30) });
    await LoteIngrediente.create({ id_ingrediente: 1, cantidad_actual: 5, cantidad_inicial: 10, fecha_ingreso: diasDesdeHoy(-10), fecha_venc: diasDesdeHoy(40) });
    await LoteIngrediente.create({ id_ingrediente: 1, cantidad_actual: 50, cantidad_inicial: 50, fecha_ingreso: diasDesdeHoy(-40), fecha_venc: diasDesdeHoy(-2) });

    // 2. "Azucar": stock_minimo 10, lote vigente 25 (vence hoy) -> NOT stockBajo, SÍ alerta vencimiento hoy
    await Ingrediente.create({ id_ingrediente: 2, nombre_ing: 'Azucar', stock_minimo: 10, unidad_medida: 'Kg' });
    await LoteIngrediente.create({ id_ingrediente: 2, cantidad_actual: 25, cantidad_inicial: 30, fecha_ingreso: diasDesdeHoy(-10), fecha_venc: hoyVET() });

    // 3. "Cacao": stock_minimo 5, 0 lotes -> stockBajo (stockActual = 0)
    await Ingrediente.create({ id_ingrediente: 3, nombre_ing: 'Cacao', stock_minimo: 5, unidad_medida: 'Kg' });

    // 4. "Vainilla": stock_minimo 2, 1 lote con 0 stock -> stockBajo (stockActual = 0)
    await Ingrediente.create({ id_ingrediente: 4, nombre_ing: 'Vainilla', stock_minimo: 2, unidad_medida: 'L' });
    await LoteIngrediente.create({ id_ingrediente: 4, cantidad_actual: 0, cantidad_inicial: 5, fecha_ingreso: diasDesdeHoy(-10), fecha_venc: diasDesdeHoy(5) });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test('getStockBajo excluye lotes vencidos y retorna ítems con tipos esperados', async () => {
    const stockBajo = await AlertasService.getStockBajo();

    expect(stockBajo.length).toBe(3);

    const ids = stockBajo.map((item) => item.id_ingrediente).sort((a, b) => a - b);
    expect(ids).toEqual([1, 3, 4]);

    const harina = stockBajo.find((item) => item.id_ingrediente === 1);
    expect(harina.nombre).toBe('Harina');
    expect(harina.stockActual).toBe(15);
    expect(harina.stockMinimo).toBe(20);
    expect(harina.unidad).toBe('Kg');

    const cacao = stockBajo.find((item) => item.id_ingrediente === 3);
    expect(cacao.stockActual).toBe(0);

    const vainilla = stockBajo.find((item) => item.id_ingrediente === 4);
    expect(vainilla.stockActual).toBe(0);
  });

  test('getAlertasVencimiento incluye lotes que vencen HOY (diasRestantes 0, ALTA) y excluye ya vencidos o agotados', async () => {
    const alertas = await AlertasService.getAlertasVencimiento();

    expect(alertas).toHaveLength(1);
    expect(alertas[0]).toMatchObject({
      ingrediente: 'Azucar',
      cantidad: 25,
      diasRestantes: 0,
      criticidad: 'ALTA',
    });
  });
});
