const { Router } = require('express');
const FinanzasController = require('../controllers/FinanzasController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/tasas/actual', authenticate, FinanzasController.tasaActual);
router.post('/tasas/sincronizar', authenticate, authorize('admin', 'desarrollador'), FinanzasController.sincronizarTasa);
router.post('/tasas', authenticate, authorize('admin', 'desarrollador'), FinanzasController.registrarTasa);
router.get('/tasas', authenticate, FinanzasController.historialTasas);

module.exports = router;
