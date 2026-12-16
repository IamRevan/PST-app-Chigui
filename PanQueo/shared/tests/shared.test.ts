import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  ROLES,
  MONEDAS_PAGO,
  ESTADOS_ENTREGA,
  puedeTransicionarEstadoEntrega,
  puedeModificarPago,
  getSiguienteEstadoEntrega,
  convertUsdToBs,
  convertBsToUsd,
  formatUsd,
  formatBsAmount,
  formatBsFromUsd,
  formatDual,
  formatMoney,
  formatOriginalCurrency,
  clienteCreateSchema,
  pagoPedidoSchema,
  pedidoCreateSchema,
  loteCreateSchema,
  loginSchema,
  perfilUpdateSchema,
} from '../dist/index.js';

describe('@panqueo/shared constants', () => {
  it('exposes roles, currencies, and order states', () => {
    assert.deepEqual([...ROLES], ['admin', 'desarrollador', 'cocinero', 'vendedor']);
    assert.deepEqual([...MONEDAS_PAGO], ['USD', 'Bs', 'EUR']);
    assert.deepEqual([...ESTADOS_ENTREGA], ['Por Preparar', 'En Cocina', 'Listo', 'Entregado']);
  });

  it('enforces order delivery transitions per role', () => {
    assert.equal(getSiguienteEstadoEntrega('Por Preparar'), 'En Cocina');
    assert.equal(getSiguienteEstadoEntrega('Entregado'), null);

    assert.equal(puedeTransicionarEstadoEntrega('cocinero', 'Por Preparar', 'En Cocina'), true);
    assert.equal(puedeTransicionarEstadoEntrega('cocinero', 'En Cocina', 'Listo'), true);
    assert.equal(puedeTransicionarEstadoEntrega('cocinero', 'Listo', 'Entregado'), false);

    assert.equal(puedeTransicionarEstadoEntrega('vendedor', 'Listo', 'Entregado'), true);
    assert.equal(puedeTransicionarEstadoEntrega('vendedor', 'Por Preparar', 'En Cocina'), false);

    assert.equal(puedeTransicionarEstadoEntrega('admin', 'Listo', 'Entregado'), true);
    assert.equal(puedeTransicionarEstadoEntrega('admin', 'Por Preparar', 'Listo'), false);

    assert.equal(puedeModificarPago('cocinero'), false);
    assert.equal(puedeModificarPago('vendedor'), true);
    assert.equal(puedeModificarPago('admin'), true);
  });
});

describe('@panqueo/shared currency helpers', () => {
  it('converts between USD and Bs using BCV rate', () => {
    assert.equal(convertUsdToBs(10, 42.5), 425);
    assert.equal(convertBsToUsd(425, 42.5), 10);
    assert.equal(convertUsdToBs(10, 0), null);
    assert.equal(convertBsToUsd(100, null), null);
  });

  it('formats USD, Bs, dual, and original currencies', () => {
    assert.equal(formatUsd(1234.56), '$ 1,234.56');
    assert.equal(formatBsAmount(1234.56), '1.234,56 Bs.');
    assert.equal(formatBsFromUsd(10, 42.5), '425,00 Bs.');
    assert.equal(formatBsFromUsd(10, null), '$ 10.00 (sin tasa)');
    assert.equal(formatDual(10, 42.5), '$ 10.00 · 425,00 Bs.');
    assert.equal(formatMoney(10, 42.5, 'usd'), '$ 10.00');
    assert.equal(formatMoney(10, 42.5, 'bs'), '425,00 Bs.');
    assert.equal(formatOriginalCurrency(50, 'EUR'), '€ 50.00');
    assert.equal(formatOriginalCurrency(100, 'Bs'), '100,00 Bs.');
  });
});

describe('@panqueo/shared zod schemas', () => {
  it('validates clienteCreateSchema and coerces/trims fields', () => {
    const parsed = clienteCreateSchema.parse({
      nombre: '  Maria  ',
      cedula: ' V-12345678 ',
      correo: '',
    });
    assert.equal(parsed.nombre, 'Maria');
    assert.equal(parsed.cedula, 'V-12345678');
    assert.equal(parsed.correo, '');
  });

  it('validates pagoPedidoSchema with default currency', () => {
    const parsed = pagoPedidoSchema.parse({
      monto: '25.5',
      metodo_pago: 'Pago Movil',
    });
    assert.equal(parsed.monto, 25.5);
    assert.equal(parsed.moneda, 'USD');
  });

  it('rejects invalid pedidoCreateSchema and loteCreateSchema', () => {
    const badPedido = pedidoCreateSchema.safeParse({
      id_cliente: 1,
      fecha_entrega: '2026-02-30',
      detalles: [],
    });
    assert.equal(badPedido.success, false);

    const badLote = loteCreateSchema.safeParse({
      id_ingrediente: 1,
      cantidad_actual: -5,
      fecha_ingreso: '2026-01-01',
      fecha_venc: '2026-02-01',
    });
    assert.equal(badLote.success, false);
  });

  it('validates loginSchema and perfilUpdateSchema', () => {
    const login = loginSchema.parse({
      email: '  ADMIN@PanQueo.test ',
      password: 'secret',
    });
    assert.equal(login.email, 'admin@panqueo.test');

    const perfil = perfilUpdateSchema.safeParse({
      nombre: 'Ana',
      apellido: '',
      telefono: '04141234567',
    });
    assert.equal(perfil.success, false);
  });
});
