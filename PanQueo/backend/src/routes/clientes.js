const { Router } = require('express');
const ClienteController = require('../controllers/ClienteController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { clienteCreateSchema, clienteUpdateSchema } = require('../validators/schemas');

const router = Router();

router.get('/', authenticate, ClienteController.listar);
router.get('/:id', authenticate, ClienteController.obtener);
router.post('/', authenticate, validate({ body: clienteCreateSchema }), ClienteController.crear);
router.put('/:id', authenticate, validate({ body: clienteUpdateSchema }), ClienteController.actualizar);
router.delete('/:id', authenticate, authorize('admin', 'desarrollador'), ClienteController.eliminar);
router.get('/:id/historial', authenticate, ClienteController.historial);

module.exports = router;
