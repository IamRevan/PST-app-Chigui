process.env.NODE_ENV = 'test';

import type { Request, Response } from 'express';
import type {
  clientes,
  ingredientes,
  recetas,
  usuarios,
} from '@prisma/client';
import prisma, { disconnectPrisma } from '../../src/config/prisma';
import * as PedidoController from '../../src/controllers/PedidoController';
import * as InventarioController from '../../src/controllers/InventarioController';
import * as ComprasController from '../../src/controllers/ComprasController';
import * as ReporteController from '../../src/controllers/ReporteController';
import * as FIFOService from '../../src/services/FIFOService';

const hoyVET = (): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Caracas' }).format(new Date());

const diasDesdeHoy = (delta: number): string => {
  const d = new Date(`${hoyVET()}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
};

const toDateOnly = (fechaYmd: string): Date => new Date(`${fechaYmd}T00:00:00.000Z`);

const TABLAS_A_LIMPIAR = [
  '"auth_eventos"',
  '"consumos_lote"',
  '"detalle_lista_compras"',
  '"movimientos_inventario"',
  '"pagos_pedido"',
  '"pedido_detalles"',
  '"pedidos"',
  '"receta_ingredientes"',
  '"lotes_ingredientes"',
  '"lista_compras"',
  '"ingredientes"',
  '"recetas"',
  '"proveedores"',
  '"clientes"',
  '"historial_tasa_cambio"',
  '"sesiones"',
  '"tokens_auth"',
  '"usuarios"',
].join(', ');

const limpiarTablas = async (): Promise<void> => {
  await prisma.$executeRawUnsafe(`TRUNCATE TABLE ${TABLAS_A_LIMPIAR} RESTART IDENTITY CASCADE;`);
};

interface MockRes {
  statusCode: number;
  body: any;
  status: (code: number) => MockRes;
  json: (payload: unknown) => MockRes;
}

const mockRes = (): MockRes => {
  const res: MockRes = {
    statusCode: 200,
    body: null,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
};

const asReq = (req: Record<string, unknown>): Request => req as unknown as Request;
const asRes = (res: MockRes): Response => res as unknown as Response;

describe('Operaciones de Negocio (PostgreSQL panqueo_test)', () => {
  let adminUser: usuarios;
  let cliente: clientes;
  let harina: ingredientes;
  let azucar: ingredientes;
  let receta: recetas;

  beforeAll(async () => {
    await prisma.$queryRaw`SELECT 1`;
  });

  beforeEach(async () => {
    await limpiarTablas();
    const now = new Date();

    adminUser = await prisma.usuarios.create({
      data: {
        nombre: 'Ana',
        apellido: 'Admin',
        email: 'ana.admin@panqueo.test',
        telefono: '04121234567',
        password: 'PasswordSegura2026!',
        rol: 'admin',
        activo: true,
        email_verificado_at: now,
        created_at: now,
        updated_at: now,
      },
    });

    cliente = await prisma.clientes.create({
      data: {
        nombre: 'Carlos',
        apellido: 'Perez',
        cedula: 'V-19876543',
        telefono: '04141234567',
        created_at: now,
        updated_at: now,
      },
    });

    harina = await prisma.ingredientes.create({
      data: {
        nombre_ing: 'Harina',
        unidad_medida: 'Kg',
        stock_minimo: 5,
        created_at: now,
        updated_at: now,
      },
    });

    azucar = await prisma.ingredientes.create({
      data: {
        nombre_ing: 'Azucar',
        unidad_medida: 'Kg',
        stock_minimo: 3,
        created_at: now,
        updated_at: now,
      },
    });

    receta = await prisma.recetas.create({
      data: {
        nombre_receta: 'Torta de Chocolate',
        instrucciones: 'Hornear 45m',
        created_at: now,
        updated_at: now,
      },
    });

    await prisma.receta_ingredientes.createMany({
      data: [
        {
          id_receta: receta.id_receta,
          id_ingrediente: harina.id_ingrediente,
          cantidad_requerida: 2,
          created_at: now,
          updated_at: now,
        },
        {
          id_receta: receta.id_receta,
          id_ingrediente: azucar.id_ingrediente,
          cantidad_requerida: 1,
          created_at: now,
          updated_at: now,
        },
      ],
    });
  });

  afterAll(async () => {
    await disconnectPrisma();
  });

  describe('Pagos multi-abono (PagoPedido)', () => {
    it('registra abonos en USD, Bs y EUR, convierte con BCV, actualiza estado_pago y lista historial', async () => {
      const now = new Date();
      await prisma.historial_tasa_cambio.create({
        data: {
          fecha_registro: toDateOnly(hoyVET()),
          fecha_valor: toDateOnly(hoyVET()),
          valor_bs_por_usd: 50.0,
          valor_bs_por_eur: 55.0,
          fuente_referencia: 'BCV (test)',
          created_at: now,
          updated_at: now,
        },
      });

      const pedido = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(2)),
          costo_total: 100.0,
          monto_abonado: 0,
          estado_pago: 'Pendiente',
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });

      // Abono 1: 40 USD -> Abonado
      const res1 = mockRes();
      await PedidoController.registrarPago(
        asReq({
          params: { id: pedido.id_pedido },
          body: { monto: 40, moneda: 'USD', metodo_pago: 'Zelle', referencia: 'ZEL-001' },
          usuario: adminUser,
        }),
        asRes(res1),
      );
      expect(res1.statusCode).toBe(201);
      expect(res1.body.data.pedido.monto_abonado).toBe(40);
      expect(res1.body.data.pedido.estado_pago).toBe('Abonado');

      // Abono 2: 2000 Bs / 50 = 40 USD -> Abonado (80 USD)
      const res2 = mockRes();
      await PedidoController.registrarPago(
        asReq({
          params: { id: pedido.id_pedido },
          body: { monto: 2000, moneda: 'Bs', metodo_pago: 'Pago Movil', referencia: 'PM-999' },
          usuario: adminUser,
        }),
        asRes(res2),
      );
      expect(res2.statusCode).toBe(201);
      expect(parseFloat(res2.body.data.pago.monto_usd)).toBe(40);
      expect(parseFloat(res2.body.data.pago.tasa_bcv_usada)).toBe(50);
      expect(res2.body.data.pedido.monto_abonado).toBe(80);
      expect(res2.body.data.pedido.estado_pago).toBe('Abonado');

      // Abono 3: 20 EUR * (55/50) = 22 USD -> Pagado (102 USD >= 100)
      const res3 = mockRes();
      await PedidoController.registrarPago(
        asReq({
          params: { id: pedido.id_pedido },
          body: { monto: 20, moneda: 'EUR', metodo_pago: 'Efectivo EUR' },
          usuario: adminUser,
        }),
        asRes(res3),
      );
      expect(res3.statusCode).toBe(201);
      expect(parseFloat(res3.body.data.pago.monto_usd)).toBe(22);
      expect(res3.body.data.pedido.estado_pago).toBe('Pagado');

      // GET /pedidos/:id/pagos
      const resList = mockRes();
      await PedidoController.listarPagos(asReq({ params: { id: pedido.id_pedido } }), asRes(resList));
      expect(resList.statusCode).toBe(200);
      expect(resList.body.data.pagos).toHaveLength(3);
      expect(resList.body.data.pagos[0].Usuario.nombre).toBe('Ana');
      expect(resList.body.data.total_abonado_usd).toBe(102);
      expect(resList.body.data.saldo_pendiente_usd).toBe(0);
    });

    it('rechaza pago en Bs sin tasa BCV vigente y pagos en pedidos Cancelados', async () => {
      const now = new Date();
      const pedido = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 50,
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });

      const resSinTasa = mockRes();
      await PedidoController.registrarPago(
        asReq({
          params: { id: pedido.id_pedido },
          body: { monto: 500, moneda: 'Bs', metodo_pago: 'Pago Movil' },
          usuario: adminUser,
        }),
        asRes(resSinTasa),
      );
      expect(resSinTasa.statusCode).toBe(400);

      await prisma.pedidos.update({
        where: { id_pedido: pedido.id_pedido },
        data: { estado_entrega: 'Cancelado', updated_at: new Date() },
      });

      const resCancelado = mockRes();
      await PedidoController.registrarPago(
        asReq({
          params: { id: pedido.id_pedido },
          body: { monto: 10, moneda: 'USD', metodo_pago: 'Efectivo USD' },
          usuario: adminUser,
        }),
        asRes(resCancelado),
      );
      expect(resCancelado.statusCode).toBe(400);
    });
  });

  describe('Cancelacion con reversa FIFO y merma de produccion', () => {
    it('reintegra lotes consumidos y registra MovimientoInventario reversa_cancelacion', async () => {
      const now = new Date();
      const loteH = await prisma.lotes_ingredientes.create({
        data: {
          id_ingrediente: harina.id_ingrediente,
          cantidad_inicial: 10,
          cantidad_actual: 10,
          fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
          fecha_venc: toDateOnly(diasDesdeHoy(30)),
          created_at: now,
          updated_at: now,
        },
      });
      const loteA = await prisma.lotes_ingredientes.create({
        data: {
          id_ingrediente: azucar.id_ingrediente,
          cantidad_inicial: 5,
          cantidad_actual: 5,
          fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
          fecha_venc: toDateOnly(diasDesdeHoy(30)),
          created_at: now,
          updated_at: now,
        },
      });

      const pedido = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 60,
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });
      await prisma.pedido_detalles.create({
        data: {
          id_pedido: pedido.id_pedido,
          id_receta: receta.id_receta,
          cantidad: 2,
          created_at: now,
          updated_at: now,
        },
      });

      await FIFOService.consumirIngredientes(pedido.id_pedido, { usuarioId: adminUser.id_usuario });
      const loteHConsumido = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteH.id_lote } });
      const loteAConsumido = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteA.id_lote } });
      expect(Number(loteHConsumido.cantidad_actual)).toBe(6);
      expect(Number(loteAConsumido.cantidad_actual)).toBe(3);

      const resCancel = mockRes();
      await PedidoController.cancelar(
        asReq({
          params: { id: pedido.id_pedido },
          body: { reintegrar_inventario: true, motivo: 'Cliente cancelo a tiempo' },
          usuario: adminUser,
        }),
        asRes(resCancel),
      );

      expect(resCancel.statusCode).toBe(200);
      expect(resCancel.body.data.reintegrado).toBe(true);
      expect(resCancel.body.data.lotes_afectados).toBe(2);
      expect(resCancel.body.data.pedido.estado_entrega).toBe('Cancelado');

      const loteHReintegrado = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteH.id_lote } });
      const loteAReintegrado = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteA.id_lote } });
      expect(Number(loteHReintegrado.cantidad_actual)).toBe(10);
      expect(Number(loteAReintegrado.cantidad_actual)).toBe(5);

      const movsReversa = await prisma.movimientos_inventario.findMany({
        where: { id_pedido: pedido.id_pedido, tipo: 'reversa_cancelacion' },
      });
      expect(movsReversa).toHaveLength(2);
      expect(movsReversa[0].motivo).toBe('Cliente cancelo a tiempo');

      // Re-cancelar debe fallar 400
      const resReCancel = mockRes();
      await PedidoController.cancelar(
        asReq({ params: { id: pedido.id_pedido }, body: {}, usuario: adminUser }),
        asRes(resReCancel),
      );
      expect(resReCancel.statusCode).toBe(400);
    });

    it('registra merma_produccion sin reintegrar stock cuando reintegrar_inventario === false', async () => {
      const now = new Date();
      const loteH = await prisma.lotes_ingredientes.create({
        data: {
          id_ingrediente: harina.id_ingrediente,
          cantidad_inicial: 10,
          cantidad_actual: 10,
          fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
          fecha_venc: toDateOnly(diasDesdeHoy(30)),
          created_at: now,
          updated_at: now,
        },
      });
      const loteA = await prisma.lotes_ingredientes.create({
        data: {
          id_ingrediente: azucar.id_ingrediente,
          cantidad_inicial: 5,
          cantidad_actual: 5,
          fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
          fecha_venc: toDateOnly(diasDesdeHoy(30)),
          created_at: now,
          updated_at: now,
        },
      });

      const pedido = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 40,
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });
      await FIFOService.consumirIngredientes(pedido.id_pedido, { usuarioId: adminUser.id_usuario });

      const resCancel = mockRes();
      await PedidoController.cancelar(
        asReq({
          params: { id: pedido.id_pedido },
          body: { reintegrar_inventario: false, motivo: 'Ya estaba horneada' },
          usuario: adminUser,
        }),
        asRes(resCancel),
      );

      expect(resCancel.statusCode).toBe(200);
      expect(resCancel.body.data.reintegrado).toBe(false);
      expect(resCancel.body.data.lotes_afectados).toBe(0);

      const loteHActual = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteH.id_lote } });
      const loteAActual = await prisma.lotes_ingredientes.findUniqueOrThrow({ where: { id_lote: loteA.id_lote } });
      expect(Number(loteHActual.cantidad_actual)).toBe(8);
      expect(Number(loteAActual.cantidad_actual)).toBe(4);

      const movsMerma = await prisma.movimientos_inventario.findMany({
        where: { id_pedido: pedido.id_pedido, tipo: 'merma_produccion' },
      });
      expect(movsMerma).toHaveLength(2);
      expect(Number(movsMerma[0].cantidad_delta)).toBe(0);
      expect(movsMerma[0].motivo).toBe('Ya estaba horneada');
    });
  });

  describe('Bitacora de MovimientoInventario (ajuste, compra y listado)', () => {
    it('registra movimientos en ajuste y completarLista, y los expone en GET /inventario/movimientos', async () => {
      const now = new Date();
      const lote = await prisma.lotes_ingredientes.create({
        data: {
          id_ingrediente: harina.id_ingrediente,
          cantidad_inicial: 20,
          cantidad_actual: 20,
          fecha_ingreso: toDateOnly(diasDesdeHoy(-1)),
          fecha_venc: toDateOnly(diasDesdeHoy(60)),
          created_at: now,
          updated_at: now,
        },
      });

      const resAjuste = mockRes();
      await InventarioController.ajustarInventario(
        asReq({
          body: { id_lote: lote.id_lote, nueva_cantidad: 17, motivo: 'Conteo fisico semanal' },
          usuario: adminUser,
        }),
        asRes(resAjuste),
      );
      expect(resAjuste.statusCode).toBe(200);

      const lista = await prisma.lista_compras.create({
        data: {
          fecha_creacion: toDateOnly(hoyVET()),
          estado_lista: 'Borrador',
          created_at: now,
          updated_at: now,
        },
      });
      await prisma.detalle_lista_compras.create({
        data: {
          id_lista: lista.id_lista,
          id_ingrediente: azucar.id_ingrediente,
          cantidad_sugerida: 10,
          cantidad_comprada: 8,
          precio_estimado_unitario: 2.5,
          created_at: now,
          updated_at: now,
        },
      });

      const resCompra = mockRes();
      await ComprasController.completarLista(
        asReq({ params: { id: lista.id_lista }, body: { fecha_venc: diasDesdeHoy(90) }, usuario: adminUser }),
        asRes(resCompra),
      );
      expect(resCompra.statusCode).toBe(200);

      const resMovs = mockRes();
      await InventarioController.listarMovimientos(asReq({ query: { limit: '10' } }), asRes(resMovs));
      expect(resMovs.statusCode).toBe(200);
      expect(resMovs.body.data.movimientos).toHaveLength(2);

      const resHarina = mockRes();
      await InventarioController.listarMovimientos(
        asReq({ query: { id_ingrediente: String(harina.id_ingrediente), limit: '10' } }),
        asRes(resHarina),
      );
      expect(resHarina.body.data.movimientos).toHaveLength(1);
      expect(resHarina.body.data.movimientos[0].tipo).toBe('ajuste');
      expect(parseFloat(resHarina.body.data.movimientos[0].cantidad_delta)).toBe(-3);
      expect(resHarina.body.data.movimientos[0].motivo).toBe('Conteo fisico semanal');
      expect(resHarina.body.data.movimientos[0].Usuario.nombre).toBe('Ana');
      expect(resHarina.body.data.movimientos[0].Ingrediente.nombre_ing).toBe('Harina');
    });
  });

  describe('Reportes: cierre-caja, agenda-produccion y exclusion de Cancelado en balance', () => {
    it('genera cierre de caja agrupado por metodo/moneda y calcula total_bs_estimado', async () => {
      const now = new Date();
      await prisma.historial_tasa_cambio.create({
        data: {
          fecha_registro: toDateOnly(hoyVET()),
          fecha_valor: toDateOnly(hoyVET()),
          valor_bs_por_usd: 40.0,
          fuente_referencia: 'BCV (test)',
          created_at: now,
          updated_at: now,
        },
      });

      const pedido = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 100,
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });

      await prisma.pagos_pedido.create({
        data: {
          id_pedido: pedido.id_pedido,
          monto_usd: 25,
          monto_original: 25,
          moneda: 'USD',
          metodo_pago: 'Zelle',
          usuario_id: adminUser.id_usuario,
          fecha_pago: new Date(`${hoyVET()}T10:00:00-04:00`),
        },
      });
      await prisma.pagos_pedido.create({
        data: {
          id_pedido: pedido.id_pedido,
          monto_usd: 15,
          monto_original: 600,
          moneda: 'Bs',
          tasa_bcv_usada: 40,
          metodo_pago: 'Pago Movil',
          usuario_id: adminUser.id_usuario,
          fecha_pago: new Date(`${hoyVET()}T14:30:00-04:00`),
        },
      });

      const resCierre = mockRes();
      await ReporteController.cierreCaja(asReq({ query: { fecha: hoyVET() } }), asRes(resCierre));
      expect(resCierre.statusCode).toBe(200);
      expect(resCierre.body.data.cantidad_pagos).toBe(2);
      expect(resCierre.body.data.total_usd).toBe(40);
      expect(resCierre.body.data.total_bs_estimado).toBe(1600);
      expect(resCierre.body.data.por_metodo).toHaveLength(2);
    });

    it('genera agenda de produccion con insumos consolidados contra stock util no vencido y excluye Cancelados del balance', async () => {
      const now = new Date();
      // Lote vencido de harina (NO debe contar) + lote util
      await prisma.lotes_ingredientes.createMany({
        data: [
          {
            id_ingrediente: harina.id_ingrediente,
            cantidad_inicial: 50,
            cantidad_actual: 50,
            fecha_ingreso: toDateOnly(diasDesdeHoy(-20)),
            fecha_venc: toDateOnly(diasDesdeHoy(-1)),
            created_at: now,
            updated_at: now,
          },
          {
            id_ingrediente: harina.id_ingrediente,
            cantidad_inicial: 3,
            cantidad_actual: 3,
            fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
            fecha_venc: toDateOnly(diasDesdeHoy(20)),
            created_at: now,
            updated_at: now,
          },
          {
            id_ingrediente: azucar.id_ingrediente,
            cantidad_inicial: 10,
            cantidad_actual: 10,
            fecha_ingreso: toDateOnly(diasDesdeHoy(-2)),
            fecha_venc: toDateOnly(diasDesdeHoy(20)),
            created_at: now,
            updated_at: now,
          },
        ],
      });

      const p1 = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 50,
          estado_entrega: 'Por_Preparar',
          created_at: now,
          updated_at: now,
        },
      });
      await prisma.pedido_detalles.create({
        data: {
          id_pedido: p1.id_pedido,
          id_receta: receta.id_receta,
          cantidad: 2,
          created_at: now,
          updated_at: now,
        },
      }); // 4 Kg harina, 2 Kg azucar

      const pCancelado = await prisma.pedidos.create({
        data: {
          id_cliente: cliente.id_cliente,
          id_receta: receta.id_receta,
          fecha_pedido: toDateOnly(hoyVET()),
          fecha_entrega: toDateOnly(diasDesdeHoy(1)),
          costo_total: 999,
          estado_entrega: 'Cancelado',
          created_at: now,
          updated_at: now,
        },
      });
      await prisma.pedido_detalles.create({
        data: {
          id_pedido: pCancelado.id_pedido,
          id_receta: receta.id_receta,
          cantidad: 10,
          created_at: now,
          updated_at: now,
        },
      });

      const resAgenda = mockRes();
      await ReporteController.agendaProduccion(
        asReq({ query: { fecha_inicio: hoyVET(), fecha_fin: diasDesdeHoy(5) } }),
        asRes(resAgenda),
      );
      expect(resAgenda.statusCode).toBe(200);
      expect(resAgenda.body.data.total_pedidos).toBe(1);
      expect(resAgenda.body.data.dias).toHaveLength(1);
      expect(resAgenda.body.data.dias[0].pedidos[0].items[0].nombre_receta).toBe('Torta de Chocolate');

      const insHarina = resAgenda.body.data.insumos_consolidados.find(
        (i: { id_ingrediente: number }) => i.id_ingrediente === harina.id_ingrediente,
      );
      const insAzucar = resAgenda.body.data.insumos_consolidados.find(
        (i: { id_ingrediente: number }) => i.id_ingrediente === azucar.id_ingrediente,
      );
      expect(insHarina).toMatchObject({ requerido: 4, disponible: 3, faltante: 1, suficiente: false });
      expect(insAzucar).toMatchObject({ requerido: 2, disponible: 10, faltante: 0, suficiente: true });

      const resBalance = mockRes();
      await ReporteController.balancePedidos(asReq({}), asRes(resBalance));
      expect(resBalance.statusCode).toBe(200);
      expect(resBalance.body.data.totalPedidos).toBe(1);
      expect(resBalance.body.data.totalVentas).toBe(50);
    });
  });
});
