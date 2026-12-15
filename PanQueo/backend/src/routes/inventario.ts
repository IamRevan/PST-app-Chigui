import { Router } from 'express';
import * as InventarioController from '../controllers/InventarioController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import {
  ingredienteCreateSchema,
  ingredienteUpdateSchema,
  loteCreateSchema,
  ajusteStockSchema,
} from '../validators/schemas';

const router: Router = Router();

router.get('/ingredientes', authenticate, InventarioController.listarIngredientes);
router.get('/ingredientes/:id', authenticate, InventarioController.obtenerIngrediente);
router.post('/ingredientes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: ingredienteCreateSchema }), InventarioController.crearIngrediente);
router.put('/ingredientes/:id', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: ingredienteUpdateSchema }), InventarioController.actualizarIngrediente);
router.get('/lotes', authenticate, InventarioController.listarLotes);
router.post('/lotes', authenticate, authorize('admin', 'desarrollador', 'cocinero'), validate({ body: loteCreateSchema }), InventarioController.crearLote);
router.post('/ajuste', authenticate, authorize('admin', 'desarrollador'), validate({ body: ajusteStockSchema }), InventarioController.ajustarInventario);
router.get('/movimientos', authenticate, InventarioController.listarMovimientos);
router.get('/alertas', authenticate, InventarioController.alertas);

export = router;
