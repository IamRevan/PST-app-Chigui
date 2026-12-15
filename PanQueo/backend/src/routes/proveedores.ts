import { Router } from 'express';
import * as ProveedorController from '../controllers/ProveedorController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { proveedorCreateSchema, proveedorUpdateSchema } from '../validators/schemas';

const router: Router = Router();

router.get('/', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.listar);
router.get('/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ProveedorController.obtener);
router.post('/', authenticate, authorize('admin', 'desarrollador'), validate({ body: proveedorCreateSchema }), ProveedorController.crear);
router.put('/:id', authenticate, authorize('admin', 'desarrollador'), validate({ body: proveedorUpdateSchema }), ProveedorController.actualizar);

export = router;
