const { Router } = require('express');
const ProveedorController = require('../controllers/ProveedorController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { proveedorCreateSchema, proveedorUpdateSchema } = require('../validators/schemas');

const router = Router();

router.get('/', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.listar);
router.get('/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.obtener);
router.post('/', authenticate, authorize('admin', 'desarrollador'), validate({ body: proveedorCreateSchema }), ProveedorController.crear);
router.put('/:id', authenticate, authorize('admin', 'desarrollador'), validate({ body: proveedorUpdateSchema }), ProveedorController.actualizar);

module.exports = router;
