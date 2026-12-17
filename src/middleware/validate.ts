import { Request, Response, NextFunction, RequestHandler } from 'express';
import { ZodType } from 'zod';
import { ValidationError } from '../types';

export function validate(schema: ZodType): RequestHandler {
  return (req: Request, res: Response, next: NextFunction): void => {
    const result = schema.safeParse(req.body);

    if (!result.success) {
      const errors: ValidationError[] = result.error.issues.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));
      res.status(400).json({ errors });
      return;
    }

    req.body = result.data;
    next();
  };
}
