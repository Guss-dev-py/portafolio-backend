/**
 * Contenido inicial: en una base nueva carga los proyectos de
 * database/seed/projects.sql y sus imágenes a la tabla `images`. Corre igual
 * en Docker (lo llama deploy.sh) que contra Supabase (npm run seed).
 */

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { seedIfEmpty, importImagesFromDir } from '../seed';

let dir: string;
const query = vi.fn();
const db = { query };

beforeEach(() => {
  query.mockReset();
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'seed-test-'));
  fs.mkdirSync(path.join(dir, 'uploads'));
  fs.writeFileSync(path.join(dir, 'projects.sql'), "INSERT INTO projects (name) VALUES ('Demo') ON CONFLICT DO NOTHING;");
  fs.writeFileSync(path.join(dir, 'uploads', 'demo-0123456789ab.webp'), Buffer.from('RIFF0000WEBP'));
});

afterEach(() => fs.rmSync(dir, { recursive: true, force: true }));

describe('seedIfEmpty', () => {
  it('con proyectos cargados no toca nada: un stack en uso nunca se pisa', async () => {
    query.mockResolvedValueOnce({ rows: [{ n: 3 }] });

    const result = await seedIfEmpty(db, dir);

    expect(result).toEqual({ seeded: false, projects: 3, images: 0 });
    expect(query).toHaveBeenCalledTimes(1);
  });

  it('con la tabla vacía aplica projects.sql y carga sus imágenes en la base', async () => {
    query
      .mockResolvedValueOnce({ rows: [{ n: 0 }] }) // count antes
      .mockResolvedValueOnce({ rows: [] })          // projects.sql
      .mockResolvedValueOnce({ rowCount: 1 })       // INSERT de la imagen
      .mockResolvedValueOnce({ rows: [{ n: 1 }] }); // count después

    const result = await seedIfEmpty(db, dir);

    expect(result).toEqual({ seeded: true, projects: 1, images: 1 });
    expect(query.mock.calls[1][0]).toContain("INSERT INTO projects (name) VALUES ('Demo')");
    const [sql, params] = query.mock.calls[2];
    expect(sql).toMatch(/INSERT INTO images .* ON CONFLICT \(filename\) DO NOTHING/s);
    expect(params[0]).toBe('demo-0123456789ab.webp');
  });
});

describe('importImagesFromDir', () => {
  it('sube sólo archivos con nombre de imagen nuestra y cuenta los nuevos', async () => {
    fs.writeFileSync(path.join(dir, 'uploads', 'LEEME.txt'), 'no');
    fs.writeFileSync(path.join(dir, 'uploads', 'Foto Con Espacios.webp'), 'no');
    fs.writeFileSync(path.join(dir, 'uploads', 'ya-cargada-111111111111.webp'), Buffer.from('RIFF0000WEBP'));
    query
      .mockResolvedValueOnce({ rowCount: 1 })  // demo: nueva
      .mockResolvedValueOnce({ rowCount: 0 }); // ya-cargada: ON CONFLICT

    const nuevas = await importImagesFromDir(db, path.join(dir, 'uploads'));

    expect(nuevas).toBe(1);
    const nombres = query.mock.calls.map((c) => c[1][0]).sort();
    expect(nombres).toEqual(['demo-0123456789ab.webp', 'ya-cargada-111111111111.webp']);
  });

  it('una carpeta que no existe no es un error: devuelve 0', async () => {
    expect(await importImagesFromDir(db, path.join(dir, 'no-existe'))).toBe(0);
    expect(query).not.toHaveBeenCalled();
  });
});

describe('database/seed/projects.sql', () => {
  const sql = fs.readFileSync(path.join(__dirname, '../../../database/seed/projects.sql'), 'utf8');

  it('el proyecto Portafolio apunta a los repos vigentes, no al monorepo archivado', () => {
    expect(sql).not.toMatch(/github\.com\/Guss-dev-py\/portafolio'/);
    expect(sql).toContain('https://github.com/Guss-dev-py/portafolio-frontend');
    expect(sql).toContain('https://github.com/Guss-dev-py/portafolio-backend');
  });

  it('cada descripción entra en el límite de 500 caracteres que valida la API', () => {
    const descripciones = [...sql.matchAll(/VALUES \('[^']*', '(?:[^']|'')*', '((?:[^']|'')*)'/g)].map((m) =>
      m[1].replace(/''/g, "'"),
    );
    expect(descripciones.length).toBeGreaterThan(0);
    for (const d of descripciones) expect(d.length).toBeLessThanOrEqual(500);
  });

  it('la descripción no arrastra cifras viejas', () => {
    expect(sql).not.toContain('281 tests');
    expect(sql).not.toContain('cuatro contenedores');
  });
});
