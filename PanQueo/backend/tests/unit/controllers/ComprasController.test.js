const ComprasController = require('../../../src/controllers/ComprasController');
const { ListaCompra, DetalleListaCompra, LoteIngrediente } = require('../../../src/models');
const sequelize = require('../../../src/config/database');

jest.mock('../../../src/models', () => ({
  ListaCompra: {
    findByPk: jest.fn(),
    findAll: jest.fn(),
    create: jest.fn(),
  },
  DetalleListaCompra: {
    findAll: jest.fn(),
    bulkCreate: jest.fn(),
    destroy: jest.fn(),
  },
  LoteIngrediente: {
    bulkCreate: jest.fn(),
  },
  Ingrediente: {},
}));

jest.mock('../../../src/config/database', () => ({
  transaction: jest.fn(),
}));

const hoyVET = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());
const diasDesdeHoy = (delta) => {
  const d = new Date(`${hoyVET()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

describe('ComprasController Unit Tests (RF-02)', () => {
  let mockTransaction;
  let res;

  beforeEach(() => {
    jest.clearAllMocks();
    mockTransaction = {
      LOCK: { UPDATE: 'UPDATE' },
      commit: jest.fn().mockResolvedValue(),
      rollback: jest.fn().mockResolvedValue(),
    };
    sequelize.transaction.mockResolvedValue(mockTransaction);
    res = {
      status: jest.fn().mockReturnThis(),
      json: jest.fn().mockReturnThis(),
    };
  });

  describe('actualizarLista', () => {
    it('bloquea revertir una lista Completada a Borrador (idempotencia RF-02)', async () => {
      const lista = { id_lista: 1, estado_lista: 'Completada', save: jest.fn() };
      ListaCompra.findByPk.mockResolvedValue(lista);

      await ComprasController.actualizarLista(
        { params: { id: 1 }, body: { estado_lista: 'Borrador' } },
        res
      );

      expect(ListaCompra.findByPk).toHaveBeenCalledWith(1, {
        transaction: mockTransaction,
        lock: 'UPDATE',
      });
      expect(res.status).toHaveBeenCalledWith(400);
      expect(lista.save).not.toHaveBeenCalled();
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });
  });

  describe('completarLista', () => {
    it('omite ítems con cantidad_comprada === 0 (sin caer a cantidad_sugerida) y guarda moneda USD', async () => {
      const lista = { id_lista: 5, estado_lista: 'Borrador', save: jest.fn().mockResolvedValue(true) };
      ListaCompra.findByPk.mockResolvedValue(lista);
      DetalleListaCompra.findAll.mockResolvedValue([
        { id_ingrediente: 1, cantidad_sugerida: '10.00', cantidad_comprada: '0.00', precio_estimado_unitario: '5.00' },
        { id_ingrediente: 2, cantidad_sugerida: '10.00', cantidad_comprada: '6.00', precio_estimado_unitario: '3.50' },
      ]);
      LoteIngrediente.bulkCreate.mockResolvedValue([]);

      const fechaFutura = diasDesdeHoy(90);
      await ComprasController.completarLista(
        { params: { id: 5 }, body: { fecha_venc: fechaFutura } },
        res
      );

      expect(ListaCompra.findByPk).toHaveBeenCalledWith(5, {
        transaction: mockTransaction,
        lock: 'UPDATE',
      });
      expect(LoteIngrediente.bulkCreate).toHaveBeenCalledWith(
        [
          expect.objectContaining({
            id_ingrediente: 2,
            cantidad_actual: 6,
            cantidad_inicial: 6,
            fecha_ingreso: hoyVET(),
            fecha_venc: fechaFutura,
            precio_compra_unitario: '3.50',
            moneda: 'USD',
          }),
        ],
        { transaction: mockTransaction, validate: true }
      );
      expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
    });

    it('rechaza fecha_venc pasada en zona VET', async () => {
      const lista = { id_lista: 5, estado_lista: 'Borrador', save: jest.fn() };
      ListaCompra.findByPk.mockResolvedValue(lista);

      await ComprasController.completarLista(
        { params: { id: 5 }, body: { fecha_venc: diasDesdeHoy(-2) } },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(LoteIngrediente.bulkCreate).not.toHaveBeenCalled();
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });

    it('rechaza completar una lista que ya está Completada', async () => {
      const lista = { id_lista: 5, estado_lista: 'Completada', save: jest.fn() };
      ListaCompra.findByPk.mockResolvedValue(lista);

      await ComprasController.completarLista(
        { params: { id: 5 }, body: {} },
        res
      );

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });
  });
});
