import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { ZodType } from 'zod';

export interface ValidateSchemas {
  body?: ZodType;
  query?: ZodType;
  params?: ZodType;
}

export interface ValidationIssue {
  field: string;
  message: string;
  code: string;
  location: 'body' | 'query' | 'params';
}

const formatIssues = (
  location: 'body' | 'query' | 'params',
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string; code: string }>,
): ValidationIssue[] =>
  issues.map((issue) => ({
    field: issue.path.length > 0 ? issue.path.map(String).join('.') : location,
    message: issue.message,
    code: issue.code,
    location,
  }));

/**
 * Middleware de validación declarativa con Zod para body, query y params.
 * Responde 400 VALIDACION_ERROR ante entradas inválidas y reemplaza cada segmento
 * validado en req con el resultado parseado/coercionado.
 */
export const validate = (schemas: ValidateSchemas): RequestHandler => {
  return (req: Request, res: Response, next: NextFunction): void => {
    const errors: ValidationIssue[] = [];
    let parsedParams: unknown;
    let parsedQuery: unknown;
    let parsedBody: unknown;

    if (schemas.params) {
      const result = schemas.params.safeParse(req.params ?? {});
      if (!result.success) {
        errors.push(...formatIssues('params', result.error.issues));
      } else {
        parsedParams = result.data;
      }
    }

    if (schemas.query) {
      const result = schemas.query.safeParse(req.query ?? {});
      if (!result.success) {
        errors.push(...formatIssues('query', result.error.issues));
      } else {
        parsedQuery = result.data;
      }
    }

    if (schemas.body) {
      const result = schemas.body.safeParse(req.body ?? {});
      if (!result.success) {
        errors.push(...formatIssues('body', result.error.issues));
      } else {
        parsedBody = result.data;
      }
    }

    if (errors.length > 0) {
      res.status(400).json({
        status: 'error',
        code: 'VALIDACION_ERROR',
        message: errors[0]?.message || 'Datos de entrada inválidos',
        errors,
      });
      return;
    }

    if (schemas.params) req.params = parsedParams as Request['params'];
    if (schemas.query) req.query = parsedQuery as Request['query'];
    if (schemas.body) req.body = parsedBody;

    next();
  };
};

export default validate;
