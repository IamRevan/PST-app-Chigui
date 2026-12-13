const { Router } = require('express');
const AsistenteController = require('../controllers/AsistenteController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/prediccion-compra', authenticate, authorize('admin', 'desarrollador', 'cocinero'), AsistenteController.prediccionCompra);
router.get('/sugerencias-precios', authenticate, authorize('admin', 'desarrollador', 'cocinero'), AsistenteController.sugerenciasPrecios);
router.post('/anomalias', authenticate, authorize('admin', 'desarrollador'), AsistenteController.registrarAnomalia);

module.exports = router;
