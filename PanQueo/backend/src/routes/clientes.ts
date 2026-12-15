import { Router } from 'express';
import * as ClienteController from '../controllers/ClienteController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { clienteCreateSchema, clienteUpdateSchema } from '../validators/schemas';

const router: Router = Router();

router.get('/', authenticate, ClienteController.listar);
router.get('/:id', authenticate, ClienteController.obtener);
router.post('/', authenticate, validate({ body: clienteCreateSchema }), ClienteController.crear);
router.put('/:id', authenticate, validate({ body: clienteUpdateSchema }), ClienteController.actualizar);
router.delete('/:id', authenticate, authorize('admin', 'desarrollador'), ClienteController.eliminar);
router.get('/:id/historial', authenticate, ClienteController.historial);

export = router;
