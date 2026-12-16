import type { Request, Response, NextFunction } from 'express';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

/**
 * Headers de seguridad para una API JSON detrás de nginx.
 * CORP en cross-origin: las imágenes de /api/uploads se consumen desde el
 * frontend de dev (localhost:5173) que es otro origin que el backend (3001).
 */
export const securityHeaders = helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
});

/**
 * Límite generoso para mutaciones autenticadas (defensa en profundidad);
 * los GET/HEAD/OPTIONS no se limitan. Login y contact tienen limiters propios
 * más estrictos que se aplican además de éste.
 */
export const mutationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 300,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  skip: (req) => req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS',
  message: { error: 'Demasiadas operaciones. Esperá unos minutos.' },
});

/**
 * En producción Vercel reenvía /api al backend y cachea lo que éste le indique
 * con Cache-Control. Sin un default explícito, una respuesta privada del admin
 * podría quedar guardada en el CDN. Todo sale `no-store` salvo que la ruta lo
 * pise (las imágenes, que son inmutables, declaran su propia caché).
 */
export function noStoreByDefault(_req: Request, res: Response, next: NextFunction): void {
  res.set('Cache-Control', 'no-store');
  next();
}
