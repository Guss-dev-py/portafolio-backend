/**
 * /api/uploads: el admin sube una imagen (JWT), se optimiza a webp y se guarda
 * en Postgres (tabla `images`), para que sobreviva en hostings sin disco
 * persistente (Render free). El GET la sirve desde la base con caché inmutable;
 * lo que quedó en disco de antes de la migración 006 se sigue sirviendo.
 */

import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest';

vi.mock('../../utils/audit', () => ({ audit: vi.fn() }));
vi.mock('../../db', () => ({ default: { query: vi.fn() } }));
import express, { type Router } from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import fs from 'fs';
import os from 'os';
import path from 'path';
import pool from '../../db';

// PNG mínimo válido (1x1 transparente)
const PNG_BYTES = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

type Row = { content: Buffer; mime_type: string };
const store = new Map<string, Row>();
const query = pool.query as unknown as ReturnType<typeof vi.fn>;

/** Una base falsa que entiende las dos consultas del router. */
function fakeImagesTable() {
  query.mockImplementation(async (sql: string, params: unknown[] = []) => {
    if (/^\s*INSERT INTO images/i.test(sql)) {
      const [filename, content, mime] = params as [string, Buffer, string];
      store.set(filename, { content, mime_type: mime });
      return { rows: [], rowCount: 1 };
    }
    if (/^\s*SELECT content, mime_type FROM images/i.test(sql)) {
      const row = store.get(params[0] as string);
      return { rows: row ? [row] : [], rowCount: row ? 1 : 0 };
    }
    throw new Error(`consulta inesperada: ${sql}`);
  });
}

let testApp: express.Express;
let uploadsDir: string;

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret';
  uploadsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'uploads-test-'));
  process.env.UPLOADS_DIR = uploadsDir;

  // Import dinámico: el router lee UPLOADS_DIR al inicializarse
  const { default: uploadsRouter } = (await import('../uploads')) as { default: Router };
  testApp = express();
  testApp.use('/api/uploads', uploadsRouter);
});

beforeEach(() => {
  store.clear();
  query.mockReset();
  fakeImagesTable();
});

afterAll(() => {
  fs.rmSync(uploadsDir, { recursive: true, force: true });
});

function makeValidToken(): string {
  return jwt.sign({ sub: 'admin' }, 'test-secret', { expiresIn: '8h' });
}

function subir(name?: string) {
  const req = request(testApp)
    .post('/api/uploads')
    .set('Authorization', `Bearer ${makeValidToken()}`);
  if (name !== undefined) req.field('name', name);
  return req.attach('image', PNG_BYTES, { filename: 'foto.png', contentType: 'image/png' });
}

const fileOf = (url: string) => url.split('/').pop()!;

describe('POST /api/uploads', () => {
  it('sin token → 401', async () => {
    const res = await request(testApp)
      .post('/api/uploads')
      .attach('image', PNG_BYTES, 'foto.png');

    expect(res.status).toBe(401);
  });

  it('sin archivo → 400', async () => {
    const res = await request(testApp)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${makeValidToken()}`);

    expect(res.status).toBe(400);
  });

  it('tipo de archivo no permitido → 400', async () => {
    const res = await request(testApp)
      .post('/api/uploads')
      .set('Authorization', `Bearer ${makeValidToken()}`)
      .attach('image', Buffer.from('no soy una imagen'), {
        filename: 'script.txt',
        contentType: 'text/plain',
      });

    expect(res.status).toBe(400);
  });

  it('PNG válido → 201, se optimiza a webp y queda en la base, no en disco', async () => {
    const res = await subir();

    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/api\/uploads\/[\w.-]+\.webp$/);

    const saved = store.get(fileOf(res.body.url));
    expect(saved).toBeDefined();
    expect(saved!.mime_type).toBe('image/webp');
    // Es realmente webp (magic bytes RIFF....WEBP)
    expect(saved!.content.subarray(0, 4).toString('ascii')).toBe('RIFF');
    expect(saved!.content.subarray(8, 12).toString('ascii')).toBe('WEBP');

    expect(fs.readdirSync(uploadsDir)).toHaveLength(0);
  });

  it('el nombre del archivo sale del nombre del proyecto', async () => {
    // El nombre de archivo es factor de ranking en búsqueda de imágenes.
    const res = await subir('Gastos Familiares');

    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/api\/uploads\/gastos-familiares-[0-9a-f]{12}\.webp$/);
  });

  it('sin nombre de proyecto usa el fallback, no rompe', async () => {
    const res = await subir();

    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/api\/uploads\/imagen-[0-9a-f]{12}\.webp$/);
  });

  it('un nombre con path traversal queda reducido a un slug inofensivo', async () => {
    const res = await subir('../../etc/passwd');

    expect(res.status).toBe(201);
    expect(res.body.url).toMatch(/^\/api\/uploads\/etc-passwd-[0-9a-f]{12}\.webp$/);
    const filename = fileOf(res.body.url);
    expect(filename).not.toContain('..');
    expect(store.has(filename)).toBe(true);
  });

  it('dos subidas del mismo proyecto no se pisan', async () => {
    const a = await subir('Portafolio');
    const b = await subir('Portafolio');

    expect(a.body.url).not.toBe(b.body.url);
    expect(store.size).toBe(2);
  });

  it('si la base falla → 500, no un "archivo inválido" que culpa al usuario', async () => {
    query.mockRejectedValueOnce(new Error('connection terminated'));

    const res = await subir('Portafolio');

    expect(res.status).toBe(500);
    expect(res.body.error).toMatch(/guardar/i);
  });
});

describe('GET /api/uploads/:archivo', () => {
  it('sirve la imagen desde la base, como webp y con caché inmutable', async () => {
    const upload = await subir('Portafolio');

    const res = await request(testApp).get(upload.body.url as string);

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('image/webp');
    // El nombre lleva un sufijo aleatorio y nunca se reescribe: se puede
    // cachear para siempre, y así el CDN de Vercel la sirve aunque el backend
    // esté dormido.
    expect(res.headers['cache-control']).toBe('public, max-age=31536000, immutable');
    expect(Buffer.compare(res.body as Buffer, store.get(fileOf(upload.body.url))!.content)).toBe(0);
  });

  it('una imagen que no existe → 404', async () => {
    const res = await request(testApp).get('/api/uploads/no-existe-000000000000.webp');
    expect(res.status).toBe(404);
  });

  it('lo que quedó en disco de antes de la migración se sigue sirviendo', async () => {
    fs.writeFileSync(path.join(uploadsDir, 'vieja-123.webp'), Buffer.from('RIFF0000WEBP'));

    const res = await request(testApp).get('/api/uploads/vieja-123.webp');

    expect(res.status).toBe(200);
    fs.rmSync(path.join(uploadsDir, 'vieja-123.webp'));
  });

  it('un nombre con caracteres raros ni siquiera llega a la base', async () => {
    const res = await request(testApp).get('/api/uploads/..%2F..%2Fetc%2Fpasswd');

    expect(res.status).toBe(404);
    expect(query).not.toHaveBeenCalled();
  });
});
