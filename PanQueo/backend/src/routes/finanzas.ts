import { NextFunction, Request, Response, Router } from 'express';
import * as FinanzasController from '../controllers/FinanzasController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { tasaCreateSchema } from '../validators/schemas';

const router: Router = Router();

const validarTasaYRegistrar = (req: Request, res: Response, next: NextFunction): void => {
  validate({ body: tasaCreateSchema })(req, res, (err?: unknown) => {
    if (err) {
      next(err);
      return;
    }
    void FinanzasController.registrarTasa(req, res);
  });
};

router.get('/tasas/actual', authenticate, FinanzasController.tasaActual);
router.post('/tasas/sincronizar', authenticate, authorize('admin', 'desarrollador'), FinanzasController.sincronizarTasa);
router.post('/tasas', authenticate, authorize('admin', 'desarrollador'), validarTasaYRegistrar);
router.get('/tasas', authenticate, FinanzasController.historialTasas);

export = router;
