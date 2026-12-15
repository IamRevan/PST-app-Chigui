const { Router } = require('express');
const PedidoController = require('../controllers/PedidoController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/', authenticate, PedidoController.listar);
router.post('/validar-stock', authenticate, PedidoController.validarStock);
router.get('/:id/pagos', authenticate, PedidoController.listarPagos);
router.post('/:id/pagos', authenticate, PedidoController.registrarPago);
router.post('/:id/cancelar', authenticate, authorize('admin', 'desarrollador'), PedidoController.cancelar);
router.get('/:id', authenticate, PedidoController.obtener);
router.post('/', authenticate, PedidoController.crear);
router.patch('/:id/estado', authenticate, PedidoController.cambiarEstado);

module.exports = router;
