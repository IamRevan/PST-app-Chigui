import { Router } from 'express';
import * as AdminController from '../controllers/AdminController';
import { authenticate, authorize } from '../middleware/auth';
import { validate } from '../middleware/validate';
import { usuarioCreateSchema } from '../validators/schemas';

const router: Router = Router();

// Todo el panel de administración requiere sesión y rol admin/desarrollador.
router.use(authenticate, authorize('admin', 'desarrollador'));

router.get('/usuarios', AdminController.listarUsuarios);
router.post('/usuarios', validate({ body: usuarioCreateSchema }), AdminController.crearUsuario);
router.patch('/usuarios/:id/rol', AdminController.cambiarRol);
router.patch('/usuarios/:id/estado', AdminController.cambiarEstado);

export = router;
