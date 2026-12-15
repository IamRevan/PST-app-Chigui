const { Router } = require('express');
const InventarioController = require('../controllers/InventarioController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  ingredienteCreateSchema,
  ingredienteUpdateSchema,
  loteCreateSchema,
  ajusteStockSchema,
} = require('../validators/schemas');

const router = Router();

router.get('/ingredientes', authenticate, InventarioController.listarIngredientes);
router.get('/ingredientes/:id', authenticate, InventarioController.obtenerIngrediente);
router.post('/ingredientes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: ingredienteCreateSchema }), InventarioController.crearIngrediente);
router.put('/ingredientes/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: ingredienteUpdateSchema }), InventarioController.actualizarIngrediente);
router.get('/lotes', authenticate, InventarioController.listarLotes);
router.post('/lotes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: loteCreateSchema }), InventarioController.crearLote);
router.post('/ajuste', authenticate, authorize('admin', 'desarrollador'), validate({ body: ajusteStockSchema }), InventarioController.ajustarInventario);
router.get('/movimientos', authenticate, InventarioController.listarMovimientos);
router.get('/alertas', authenticate, InventarioController.alertas);

module.exports = router;
