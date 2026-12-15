import { Router } from 'express';
import * as AsistenteController from '../controllers/AsistenteController';
import { authenticate, authorize } from '../middleware/auth';

const router: Router = Router();

router.get('/prediccion-compra', authenticate, authorize('admin', 'desarrollador', 'cocinero'), AsistenteController.prediccionCompra);
router.get('/sugerencias-precios', authenticate, authorize('admin', 'desarrollador', 'cocinero'), AsistenteController.sugerenciasPrecios);
router.post('/anomalias', authenticate, authorize('admin', 'desarrollador'), AsistenteController.registrarAnomalia);

export = router;
