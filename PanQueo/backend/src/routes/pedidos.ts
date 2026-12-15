import { Router } from 'express';
import * as PedidoController from '../controllers/PedidoController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  pedidoCreateSchema,
  validarStockSchema,
  pedidoEstadoSchema,
  pagoPedidoSchema,
  cancelarPedidoSchema,
} from '../validators/schemas';

const router: Router = Router();

router.get('/', authenticate, PedidoController.listar);
router.post('/validar-stock', authenticate, validate({ body: validarStockSchema }), PedidoController.validarStock);
router.get('/:id/pagos', authenticate, PedidoController.listarPagos);
router.post('/:id/pagos', authenticate, validate({ body: pagoPedidoSchema }), PedidoController.registrarPago);
router.post('/:id/cancelar', authenticate, authorize('admin', 'desarrollador'), validate({ body: cancelarPedidoSchema }), PedidoController.cancelar);
router.get('/:id', authenticate, PedidoController.obtener);
router.post('/', authenticate, validate({ body: pedidoCreateSchema }), PedidoController.crear);
router.patch('/:id/estado', authenticate, validate({ body: pedidoEstadoSchema }), PedidoController.cambiarEstado);

export = router;
