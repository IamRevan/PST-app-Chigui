const { Router } = require('express');
const ClienteController = require('../controllers/ClienteController');
const { authenticate, authorize } = require('../middleware/auth');

const router = Router();

router.get('/', authenticate, ClienteController.listar);
router.get('/:id', authenticate, ClienteController.obtener);
router.post('/', authenticate, ClienteController.crear);
router.put('/:id', authenticate, ClienteController.actualizar);
router.delete('/:id', authenticate, authorize('admin', 'desarrollador'), ClienteController.eliminar);
router.get('/:id/historial', authenticate, ClienteController.historial);

module.exports = router;
