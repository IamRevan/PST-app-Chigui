const { Router } = require('express');
const ComprasController = require('../controllers/ComprasController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const {
  compraCreateSchema,
  compraUpdateSchema,
  compraCompletarSchema,
} = require('../validators/schemas');

const router = Router();

router.get('/listas', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ComprasController.listarListas);
router.post('/listas', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraCreateSchema }), ComprasController.crearLista);
router.patch('/listas/:id', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraUpdateSchema }), ComprasController.actualizarLista);
router.patch('/listas/:id/completar', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraCompletarSchema }), ComprasController.completarLista);

module.exports = router;
