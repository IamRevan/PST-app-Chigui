process.env.NODE_ENV = 'test';

const {
  sequelize, Pedido, Receta, Ingrediente, RecetaIngrediente, LoteIngrediente, Cliente, ConsumoLote,
} = require('../../../src/models');
const fifoService = require('../../../src/services/FIFOService');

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

describe('FIFOService Unit Tests (PostgreSQL)', () => {
  let cliente;

  beforeAll(async () => {
    await sequelize.authenticate();
  });

  beforeEach(async () => {
    await limpiarTablas();
    cliente = await Cliente.create({
      nombre: 'Juan',
      apellido: 'Perez',
      cedula: 'V-12345678',
      telefono: '04121234567',
    });
  });

  afterAll(async () => {
    await sequelize.close();
  });

  describe('consumirIngredientes', () => {
    it('should consume ingredients from non-expired lotes in FEFO order based on fecha_venc ASC', async () => {
      const receta = await Receta.create({ nombre_receta: 'Pan Canilla', instrucciones: 'Delicioso pan' });
      const ing1 = await Ingrediente.create({ nombre_ing: 'Harina', unidad_medida: 'Kg' });
      const ing2 = await Ingrediente.create({ nombre_ing: 'Levadura', unidad_medida: 'Kg' });

      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing1.id_ingrediente, cantidad_requerida: 15.0 });
      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing2.id_ingrediente, cantidad_requerida: 2.0 });

      const loteH1 = await LoteIngrediente.create({
        id_ingrediente: ing1.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-10),
        fecha_venc: diasDesdeHoy(10),
      });

      const loteH2 = await LoteIngrediente.create({
        id_ingrediente: ing1.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-5),
        fecha_venc: diasDesdeHoy(30),
      });

      const loteL1 = await LoteIngrediente.create({
        id_ingrediente: ing2.id_ingrediente,
        cantidad_inicial: 5,
        cantidad_actual: 5,
        fecha_ingreso: diasDesdeHoy(-10),
        fecha_venc: diasDesdeHoy(60),
      });

      const pedido = await Pedido.create({
        id_cliente: cliente.id_cliente,
        id_receta: receta.id_receta,
        fecha_pedido: hoyVET(),
        fecha_entrega: diasDesdeHoy(2),
        costo_total: 100,
        estado_entrega: 'Por Preparar',
      });

      const res = await fifoService.consumirIngredientes(pedido.id_pedido);
      expect(res.success).toBe(true);

      await loteH1.reload();
      await loteH2.reload();
      await loteL1.reload();

      expect(parseFloat(loteH1.cantidad_actual)).toBe(0);
      expect(parseFloat(loteH2.cantidad_actual)).toBe(5);
      expect(parseFloat(loteL1.cantidad_actual)).toBe(3);

      await pedido.reload();
      expect(pedido.estado_entrega).toBe('En Cocina');
    });

    it('should NEVER consume expired lots and must fail if only expired stock exists', async () => {
      const receta = await Receta.create({ nombre_receta: 'Torta', instrucciones: 'Hornear' });
      const ing = await Ingrediente.create({ nombre_ing: 'Leche', unidad_medida: 'L' });
      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing.id_ingrediente, cantidad_requerida: 5 });

      const loteVencido = await LoteIngrediente.create({
        id_ingrediente: ing.id_ingrediente,
        cantidad_inicial: 20,
        cantidad_actual: 20,
        fecha_ingreso: diasDesdeHoy(-30),
        fecha_venc: diasDesdeHoy(-2),
      });

      const pedido = await Pedido.create({
        id_cliente: cliente.id_cliente,
        id_receta: receta.id_receta,
        fecha_pedido: hoyVET(),
        fecha_entrega: diasDesdeHoy(1),
        costo_total: 50,
        estado_entrega: 'Por Preparar',
      });

      await expect(fifoService.consumirIngredientes(pedido.id_pedido)).rejects.toThrow(
        'Stock insuficiente para Leche. Requerido: 5, Disponible: 0'
      );

      await loteVencido.reload();
      expect(parseFloat(loteVencido.cantidad_actual)).toBe(20);
    });

    it('should skip expired lots and consume only valid non-expired lots', async () => {
      const receta = await Receta.create({ nombre_receta: 'Ponque', instrucciones: 'Batir' });
      const ing = await Ingrediente.create({ nombre_ing: 'Mantequilla', unidad_medida: 'Kg' });
      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing.id_ingrediente, cantidad_requerida: 4 });

      const loteVencido = await LoteIngrediente.create({
        id_ingrediente: ing.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-20),
        fecha_venc: diasDesdeHoy(-1),
      });
      const loteVigente = await LoteIngrediente.create({
        id_ingrediente: ing.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-2),
        fecha_venc: diasDesdeHoy(20),
      });

      const pedido = await Pedido.create({
        id_cliente: cliente.id_cliente,
        id_receta: receta.id_receta,
        fecha_pedido: hoyVET(),
        fecha_entrega: diasDesdeHoy(1),
        costo_total: 30,
        estado_entrega: 'Por Preparar',
      });

      await fifoService.consumirIngredientes(pedido.id_pedido);

      await loteVencido.reload();
      await loteVigente.reload();
      expect(parseFloat(loteVencido.cantidad_actual)).toBe(10);
      expect(parseFloat(loteVigente.cantidad_actual)).toBe(6);
    });

    it('should prevent double deduction via ConsumoLote even if pedido state was altered', async () => {
      const receta = await Receta.create({ nombre_receta: 'Galletas', instrucciones: 'Hornear' });
      const ing = await Ingrediente.create({ nombre_ing: 'Cacao', unidad_medida: 'Kg' });
      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing.id_ingrediente, cantidad_requerida: 2 });

      const lote = await LoteIngrediente.create({
        id_ingrediente: ing.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-5),
        fecha_venc: diasDesdeHoy(30),
      });

      const pedido = await Pedido.create({
        id_cliente: cliente.id_cliente,
        id_receta: receta.id_receta,
        fecha_pedido: hoyVET(),
        fecha_entrega: diasDesdeHoy(1),
        costo_total: 25,
        estado_entrega: 'Por Preparar',
      });

      await fifoService.consumirIngredientes(pedido.id_pedido);
      // Simular intento de re-entrada alterando el estado en BD
      await pedido.update({ estado_entrega: 'Por Preparar' });

      await expect(fifoService.consumirIngredientes(pedido.id_pedido)).rejects.toThrow(
        'El pedido ya fue procesado a "En Cocina"'
      );

      await lote.reload();
      expect(parseFloat(lote.cantidad_actual)).toBe(8);
      expect(await ConsumoLote.count({ where: { id_pedido: pedido.id_pedido } })).toBe(1);
    });

    it('should throw error and rollback transaction if stock is insufficient for any ingredient', async () => {
      const receta = await Receta.create({ nombre_receta: 'Pan Dulce', instrucciones: 'Pan especial' });
      const ing1 = await Ingrediente.create({ nombre_ing: 'Azúcar', unidad_medida: 'Kg' });

      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing1.id_ingrediente, cantidad_requerida: 10.0 });

      const loteA1 = await LoteIngrediente.create({
        id_ingrediente: ing1.id_ingrediente,
        cantidad_inicial: 4,
        cantidad_actual: 4,
        fecha_ingreso: diasDesdeHoy(-5),
        fecha_venc: diasDesdeHoy(20),
      });

      const pedido = await Pedido.create({
        id_cliente: cliente.id_cliente,
        id_receta: receta.id_receta,
        fecha_pedido: hoyVET(),
        fecha_entrega: diasDesdeHoy(1),
        costo_total: 50,
        estado_entrega: 'Por Preparar',
      });

      await expect(fifoService.consumirIngredientes(pedido.id_pedido)).rejects.toThrow(
        'Stock insuficiente para Azúcar. Requerido: 10, Disponible: 4'
      );

      await loteA1.reload();
      expect(parseFloat(loteA1.cantidad_actual)).toBe(4);

      await pedido.reload();
      expect(pedido.estado_entrega).toBe('Por Preparar');
    });
  });

  describe('verificarStockSuficiente', () => {
    it('should correctly verify stock sufficiency across ingredients excluding expired lots', async () => {
      const receta = await Receta.create({ nombre_receta: 'Pan Francés', instrucciones: 'Pan clasico' });
      const ing1 = await Ingrediente.create({ nombre_ing: 'Harina F', unidad_medida: 'Kg' });
      const ing2 = await Ingrediente.create({ nombre_ing: 'Sal', unidad_medida: 'Kg' });

      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing1.id_ingrediente, cantidad_requerida: 5.0 });
      await RecetaIngrediente.create({ id_receta: receta.id_receta, id_ingrediente: ing2.id_ingrediente, cantidad_requerida: 2.0 });

      await LoteIngrediente.create({
        id_ingrediente: ing1.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-5),
        fecha_venc: diasDesdeHoy(20),
      });

      // Sal: 1.0 vigente + 10.0 vencido -> solo debe contar 1.0
      await LoteIngrediente.create({
        id_ingrediente: ing2.id_ingrediente,
        cantidad_inicial: 1,
        cantidad_actual: 1,
        fecha_ingreso: diasDesdeHoy(-5),
        fecha_venc: diasDesdeHoy(20),
      });
      await LoteIngrediente.create({
        id_ingrediente: ing2.id_ingrediente,
        cantidad_inicial: 10,
        cantidad_actual: 10,
        fecha_ingreso: diasDesdeHoy(-30),
        fecha_venc: diasDesdeHoy(-1),
      });

      const res = await fifoService.verificarStockSuficiente(receta.id_receta);
      expect(res.suficiente).toBe(false);
      expect(res.detalles).toHaveLength(2);

      const harinaDetail = res.detalles.find((d) => d.ingrediente === 'Harina F');
      expect(harinaDetail.requerido).toBe(5);
      expect(harinaDetail.disponible).toBe(10);
      expect(harinaDetail.suficiente).toBe(true);

      const salDetail = res.detalles.find((d) => d.ingrediente === 'Sal');
      expect(salDetail.requerido).toBe(2);
      expect(salDetail.disponible).toBe(1);
      expect(salDetail.suficiente).toBe(false);
    });
  });
});
