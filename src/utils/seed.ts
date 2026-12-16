import fs from 'fs';
import path from 'path';
import { SAFE_IMAGE_FILENAME } from './imageNames';

/** Lo único que se necesita de `pg`: sirve el pool real y un doble de test. */
export interface Queryable {
  query(sql: string, params?: unknown[]): Promise<{ rows?: Array<Record<string, unknown>>; rowCount?: number | null }>;
}

export interface SeedResult {
  seeded: boolean;
  projects: number;
  images: number;
}

async function countProjects(db: Queryable): Promise<number> {
  const { rows } = await db.query('SELECT count(*)::int AS n FROM projects');
  return Number(rows?.[0]?.n ?? 0);
}

/**
 * Sube a la tabla `images` los webp de una carpeta. Sirve para el contenido
 * inicial y para migrar un volumen `uploads` de antes de la migración 006.
 * Idempotente: lo que ya está se saltea (ON CONFLICT).
 */
export async function importImagesFromDir(db: Queryable, dir: string): Promise<number> {
  if (!fs.existsSync(dir)) return 0;

  let added = 0;
  for (const filename of fs.readdirSync(dir).sort()) {
    if (!SAFE_IMAGE_FILENAME.test(filename)) continue;
    const content = fs.readFileSync(path.join(dir, filename));
    const result = await db.query(
      `INSERT INTO images (filename, content, mime_type, size_bytes)
       VALUES ($1, $2, 'image/webp', $3)
       ON CONFLICT (filename) DO NOTHING`,
      [filename, content, content.length],
    );
    added += result.rowCount ?? 0;
  }
  return added;
}

/**
 * Carga database/seed/ sólo si la tabla `projects` está vacía, así que un
 * stack en uso nunca se pisa. projects.sql va en una sola consulta: Postgres
 * ejecuta varias sentencias de un mismo mensaje como una transacción.
 *
 * No carga messages, audit_log ni admin_users: son datos privados.
 */
export async function seedIfEmpty(db: Queryable, seedDir: string): Promise<SeedResult> {
  const before = await countProjects(db);
  if (before > 0) return { seeded: false, projects: before, images: 0 };

  await db.query(fs.readFileSync(path.join(seedDir, 'projects.sql'), 'utf8'));
  const images = await importImagesFromDir(db, path.join(seedDir, 'uploads'));
  return { seeded: true, projects: await countProjects(db), images };
}
