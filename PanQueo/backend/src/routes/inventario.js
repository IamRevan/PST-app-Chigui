const { Router } = require('express');
const InventarioController = require('../controllers/InventarioController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/ingredientes', authenticate, InventarioController.listarIngredientes);
router.get('/ingredientes/:id', authenticate, InventarioController.obtenerIngrediente);
router.post('/ingredientes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), InventarioController.crearIngrediente);
router.put('/ingredientes/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), InventarioController.actualizarIngrediente);
router.get('/lotes', authenticate, InventarioController.listarLotes);
router.post('/lotes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), InventarioController.crearLote);
router.post('/ajuste', authenticate, authorize('admin', 'desarrollador'), InventarioController.ajustarInventario);
router.get('/movimientos', authenticate, InventarioController.listarMovimientos);
router.get('/alertas', authenticate, InventarioController.alertas);

module.exports = router;
