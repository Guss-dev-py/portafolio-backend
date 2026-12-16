/**
 * Contenido inicial e importación de imágenes, desde la línea de comandos.
 *
 *   npm run seed                          carga database/seed/ si no hay proyectos
 *   npm run seed -- import-images <dir>   sube a la base los .webp de una carpeta
 *                                         (p. ej. el volumen `uploads` de antes de la 006)
 *
 * Aplica las migraciones pendientes antes, así que sirve contra una base recién
 * creada (Supabase) aunque el backend todavía no haya arrancado nunca.
 */
import 'dotenv/config';
import path from 'path';
import pool from '../db';
import { runMigrations } from '../utils/runMigrations';
import { seedIfEmpty, importImagesFromDir } from '../utils/seed';

const SEED_DIR = path.resolve(__dirname, '../../database/seed');

async function main(): Promise<void> {
  const [command = 'seed', dir] = process.argv.slice(2);
  await runMigrations();

  if (command === 'seed') {
    const r = await seedIfEmpty(pool, SEED_DIR);
    console.log(r.seeded
      ? `[seed] ${r.projects} proyectos y ${r.images} imágenes cargados`
      : `[seed] La base ya tiene ${r.projects} proyectos: no se toca`);
  } else if (command === 'import-images' && dir) {
    const added = await importImagesFromDir(pool, path.resolve(dir));
    console.log(`[seed] ${added} imágenes nuevas importadas desde ${dir}`);
  } else {
    throw new Error('Uso: seed | import-images <carpeta>');
  }
}

main()
  .catch((err: Error) => {
    console.error(err.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
