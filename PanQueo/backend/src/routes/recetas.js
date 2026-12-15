const { Router } = require('express');
const RecetaController = require('../controllers/RecetaController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { recetaCreateSchema, recetaUpdateSchema } = require('../validators/schemas');

const router = Router();

router.get('/', authenticate, RecetaController.listar);
router.get('/:id', authenticate, RecetaController.obtener);
router.post('/', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: recetaCreateSchema }), RecetaController.crear);
router.put('/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: recetaUpdateSchema }), RecetaController.actualizar);
router.delete('/:id', authenticate, authorize('admin', 'desarrollador'), RecetaController.eliminar);
router.get('/:id/simular-costo', authenticate, RecetaController.simularCosto);
router.get('/:id/verificar-stock', authenticate, RecetaController.verificarStock);

module.exports = router;
