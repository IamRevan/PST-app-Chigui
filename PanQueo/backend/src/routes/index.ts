import { Router } from 'express';
import adminRoutes from './admin';
import asistenteRoutes from './asistente';
import authRoutes from './auth';
import clientesRoutes from './clientes';
import comprasRoutes from './compras';
import finanzasRoutes from './finanzas';
import inventarioRoutes from './inventario';
import pedidosRoutes from './pedidos';
import proveedoresRoutes from './proveedores';
import recetasRoutes from './recetas';
import reportesRoutes from './reportes';

const router: Router = Router();

router.use('/auth', authRoutes);
router.use('/clientes', clientesRoutes);
router.use('/pedidos', pedidosRoutes);
router.use('/inventario', inventarioRoutes);
router.use('/recetas', recetasRoutes);
router.use('/compras', comprasRoutes);
router.use('/finanzas', finanzasRoutes);
router.use('/asistente', asistenteRoutes);
router.use('/proveedores', proveedoresRoutes);
router.use('/reportes', reportesRoutes);
router.use('/admin', adminRoutes);

export = router;
