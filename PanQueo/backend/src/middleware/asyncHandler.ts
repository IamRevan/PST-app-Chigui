import { NextFunction, Request, RequestHandler, Response } from 'express';

interface HttpErrorLike {
  status?: number;
  statusCode?: number;
  customMessage?: string;
}

type AsyncRouteHandler<TReq extends Request = Request> = (
  req: TReq,
  res: Response,
  next: NextFunction,
) => unknown | Promise<unknown>;

const asyncHandler = <TReq extends Request = Request>(
  fn: AsyncRouteHandler<TReq>,
  defaultErrorMessage = 'Error interno del servidor',
): RequestHandler => {
  return (req: Request, res: Response, next: NextFunction): Promise<void> => {
    return Promise.resolve(fn(req as TReq, res, next))
      .then(() => undefined)
      .catch((error: unknown) => {
        if (res.headersSent) {
          next(error);
          return;
        }
        const err = (error && typeof error === 'object' ? error : {}) as HttpErrorLike;
        const status = err.status || err.statusCode || 500;
        const message = err.customMessage || defaultErrorMessage;
        res.status(status).json({ status: 'error', message });
      });
  };
};

export = asyncHandler;
