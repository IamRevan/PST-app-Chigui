const { Router } = require('express');
const ComprasController = require('../controllers/ComprasController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/listas', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ComprasController.listarListas);
router.post('/listas', authenticate, authorize('admin', 'desarrollador'), ComprasController.crearLista);
router.patch('/listas/:id', authenticate, authorize('admin', 'desarrollador'), ComprasController.actualizarLista);
router.patch('/listas/:id/completar', authenticate, authorize('admin', 'desarrollador'), ComprasController.completarLista);

module.exports = router;
