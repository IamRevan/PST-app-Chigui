import { Request, Response } from 'express';
import AsistenteService from '../services/AsistenteService';

export const prediccionCompra = async (_req: Request, res: Response): Promise<void> => {
  try {
    const predicciones = await AsistenteService.predecirCompra();
    res.json({ status: 'success', data: predicciones });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al generar predicción' });
  }
};

export const registrarAnomalia = async (req: Request, res: Response): Promise<void> => {
  try {
    const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
    const { id_receta, id_ingrediente, cantidad_real_usada } = body;

    if (id_receta == null || id_ingrediente == null || cantidad_real_usada == null) {
      res.status(400).json({
        status: 'error',
        message: 'id_receta, id_ingrediente y cantidad_real_usada son requeridos',
      });
      return;
    }

    const cantidadReal = Number(cantidad_real_usada);
    if (!Number.isFinite(cantidadReal) || cantidadReal < 0) {
      res.status(400).json({
        status: 'error',
        message: 'cantidad_real_usada debe ser un número mayor o igual a cero',
      });
      return;
    }

    const anomalia = await AsistenteService.detectarAnomalias(
      id_receta as number | string,
      cantidadReal,
      id_ingrediente as number | string,
    );
    res.json({
      status: 'success',
      data: anomalia || { tipo: 'SIN_ANOMALIA', mensaje: 'Consumo dentro del rango esperado' },
    });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al registrar anomalía' });
  }
};

export const sugerenciasPrecios = async (req: Request, res: Response): Promise<void> => {
  try {
    const idReceta = req.query?.id_receta;
    if (!idReceta) {
      res.status(400).json({ status: 'error', message: 'id_receta es requerido' });
      return;
    }
    const resultado = await AsistenteService.sugerirPrecios(idReceta as string | number);
    res.json({ status: 'success', data: resultado });
  } catch {
    res.status(500).json({ status: 'error', message: 'Error al sugerir precios' });
  }
};

export default {
  prediccionCompra,
  registrarAnomalia,
  sugerenciasPrecios,
};
