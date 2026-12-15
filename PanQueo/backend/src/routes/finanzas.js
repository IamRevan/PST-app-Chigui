const { Router } = require('express');
const FinanzasController = require('../controllers/FinanzasController');
const { authenticate, authorize } = require('../middleware/auth');
const { validate } = require('../middleware/validate');
const { tasaCreateSchema } = require('../validators/schemas');

const router = Router();

const validarTasaYRegistrar = (req, res, next) =>
  validate({ body: tasaCreateSchema })(req, res, (err) => {
    if (err) return next(err);
    return FinanzasController.registrarTasa(req, res, next);
  });

router.get('/tasas/actual', authenticate, FinanzasController.tasaActual);
router.post('/tasas/sincronizar', authenticate, authorize('admin', 'desarrollador'), FinanzasController.sincronizarTasa);
router.post('/tasas', authenticate, authorize('admin', 'desarrollador'), validarTasaYRegistrar);
router.get('/tasas', authenticate, FinanzasController.historialTasas);

module.exports = router;
