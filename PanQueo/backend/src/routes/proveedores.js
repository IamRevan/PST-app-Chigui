const { Router } = require('express');
const ProveedorController = require('../controllers/ProveedorController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.listar);
router.get('/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.obtener);
router.post('/', authenticate, authorize('admin', 'desarrollador'), ProveedorController.crear);
router.put('/:id', authenticate, authorize('admin', 'desarrollador'), ProveedorController.actualizar);

module.exports = router;
