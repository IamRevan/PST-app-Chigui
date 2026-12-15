import { Router } from 'express';
import * as ComprasController from '../controllers/ComprasController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  compraCreateSchema,
  compraUpdateSchema,
  compraCompletarSchema,
} from '../validators/schemas';

const router: Router = Router();

router.get('/listas', authenticate, authorize('admin', 'desarrollador', 'cocinero'), ComprasController.listarListas);
router.post('/listas', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraCreateSchema }), ComprasController.crearLista);
router.patch('/listas/:id', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraUpdateSchema }), ComprasController.actualizarLista);
router.patch('/listas/:id/completar', authenticate, authorize('admin', 'desarrollador'), validate({ body: compraCompletarSchema }), ComprasController.completarLista);

export = router;
