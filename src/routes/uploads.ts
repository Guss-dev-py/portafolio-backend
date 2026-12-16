import { Router, Request, Response, NextFunction } from 'express';
import express from 'express';
import multer from 'multer';
import sharp from 'sharp';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import pool from '../db';
import { verifyToken } from '../middleware/auth';
import { audit } from '../utils/audit';
import { toFileSlug } from '../utils/slug';
import { SAFE_IMAGE_FILENAME } from '../utils/imageNames';

const router = Router();

const UPLOADS_DIR = process.env.UPLOADS_DIR || path.join(__dirname, '../../uploads');
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const MAX_DIMENSION = 1200; // los thumbnails del portfolio nunca superan esto

// SVG excluido a propósito: puede embeber scripts (XSS al servirse inline).
const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

// En memoria: sharp procesa el buffer y el webp resultante va a la base.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (ALLOWED_TYPES.has(file.mimetype)) cb(null, true);
    else cb(new Error('TIPO_NO_PERMITIDO'));
  },
});


// El nombre nunca se reescribe (lleva un sufijo aleatorio): se cachea para
// siempre, y el CDN de Vercel la sirve aunque el backend esté dormido.
const IMMUTABLE = 'public, max-age=31536000, immutable';

// GET /api/uploads/<archivo> — público (las imágenes se ven en el portfolio).
// Primero la base; si no está, el disco (lo subido antes de la migración 006).
router.get('/:filename', async (req: Request, res: Response, next: NextFunction) => {
  const { filename } = req.params;
  if (!SAFE_IMAGE_FILENAME.test(filename)) {
    next();
    return;
  }
  try {
    const { rows } = await pool.query<{ content: Buffer; mime_type: string }>(
      'SELECT content, mime_type FROM images WHERE filename = $1',
      [filename],
    );
    if (rows.length === 0) {
      next();
      return;
    }
    res.set('Cache-Control', IMMUTABLE).type(rows[0].mime_type).send(rows[0].content);
  } catch (err) {
    next(err);
  }
});
router.use(express.static(UPLOADS_DIR, { fallthrough: true, index: false }));

// POST /api/uploads — sube una imagen, la optimiza a webp y la guarda [JWT]
router.post('/', verifyToken, (req: Request, res: Response, next: NextFunction): void => {
  upload.single('image')(req, res, async (err: unknown) => {
    if (err) {
      if (err instanceof Error && (err.message === 'TIPO_NO_PERMITIDO' || err instanceof multer.MulterError)) {
        res.status(400).json({ error: 'Archivo inválido: se aceptan PNG, JPG, WEBP o GIF de hasta 5MB' });
        return;
      }
      next(err);
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'Falta el archivo (campo "image")' });
      return;
    }
    try {
      // El nombre del archivo es un factor de ranking en búsqueda de imágenes,
      // sólo por debajo del `alt`. Antes era `<timestamp>-<random>.webp`, que no
      // dice nada. Ahora sale del nombre del proyecto, pasado por una lista
      // blanca (ver `toFileSlug`). El sufijo aleatorio se queda: garantiza que
      // dos subidas con el mismo nombre no se pisen, y que nadie pueda
      // sobrescribir la imagen de otro proyecto adivinando su nombre.
      const slug = toFileSlug((req.body as Record<string, unknown> | undefined)?.name);
      const filename = `${slug}-${crypto.randomBytes(6).toString('hex')}.webp`;

      // Segunda barrera. El slug ya hace imposible un `..` o una barra, pero
      // esto verifica el resultado en vez de confiar en el razonamiento: el GET
      // sólo sirve nombres con esta forma.
      if (!SAFE_IMAGE_FILENAME.test(filename)) {
        res.status(400).json({ error: 'Nombre de archivo inválido' });
        return;
      }

      let webp: Buffer;
      try {
        webp = await sharp(req.file.buffer)
          // resize solo si excede el límite; nunca agranda (withoutEnlargement)
          .resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer();
      } catch {
        res.status(400).json({ error: 'No se pudo procesar la imagen' });
        return;
      }

      // En la base y no en disco: Render free no tiene disco persistente y
      // borraría las imágenes en cada reinicio. Pesan ~10 KB cada una.
      try {
        await pool.query(
          'INSERT INTO images (filename, content, mime_type, size_bytes) VALUES ($1, $2, $3, $4)',
          [filename, webp, 'image/webp', webp.length],
        );
      } catch (dbErr) {
        console.error('[uploads] No se pudo guardar la imagen:', (dbErr as Error).message);
        res.status(500).json({ error: 'No se pudo guardar la imagen. Probá de nuevo en un momento.' });
        return;
      }

      audit('image_uploaded', 'upload', filename, req.file.originalname);
      res.status(201).json({ url: `/api/uploads/${filename}` });
    } catch (unexpected) {
      next(unexpected);
    }
  });
});

export default router;
