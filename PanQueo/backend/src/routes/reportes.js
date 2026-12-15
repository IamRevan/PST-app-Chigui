const { Router } = require('express');
const ReporteController = require('../controllers/ReporteController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/produccion', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ReporteController.produccion);
router.get('/mermas', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ReporteController.mermas);
router.get('/trazabilidad', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ReporteController.trazabilidad);
router.get('/balance-pedidos', authenticate, authorize('admin', 'desarrollador'), ReporteController.balancePedidos);
router.get('/cierre-caja', authenticate, authorize('admin', 'desarrollador'), ReporteController.cierreCaja);
router.get('/agenda-produccion', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ReporteController.agendaProduccion);

module.exports = router;
