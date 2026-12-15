import { Router } from 'express';
import * as RecetaController from '../controllers/RecetaController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { recetaCreateSchema, recetaUpdateSchema } from '../validators/schemas';

const router: Router = Router();

router.get('/', authenticate, RecetaController.listar);
router.get('/:id', authenticate, RecetaController.obtener);
router.post('/', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: recetaCreateSchema }), RecetaController.crear);
router.put('/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: recetaUpdateSchema }), RecetaController.actualizar);
router.delete('/:id', authenticate, authorize('admin', 'desarrollador'), RecetaController.eliminar);
router.get('/:id/simular-costo', authenticate, RecetaController.simularCosto);
router.get('/:id/verificar-stock', authenticate, RecetaController.verificarStock);

export = router;
