/**
 * Configuración que depende del entorno de despliegue: conexión a la base
 * (Docker local o Supabase con su CA), proxies delante de Express (nginx, o
 * Vercel + Render) y la carpeta de migraciones.
 */

import { describe, it, expect } from 'vitest';
import fs from 'fs';
import path from 'path';
import { buildPoolConfig } from '../db';
import { parseTrustProxy } from '../utils/trustProxy';
import { resolveMigrationsDir } from '../utils/runMigrations';

const CA = '-----BEGIN CERTIFICATE-----\nMIIB\n-----END CERTIFICATE-----';

describe('buildPoolConfig', () => {
  it('sin CA usa la URL tal cual (Docker local, sin SSL)', () => {
    const cfg = buildPoolConfig({ DATABASE_URL: 'postgresql://u:p@postgres:5432/portfolio' });
    expect(cfg.connectionString).toBe('postgresql://u:p@postgres:5432/portfolio');
    expect(cfg.ssl).toBeUndefined();
  });

  it('con DATABASE_CA_CERT verifica el certificado contra esa CA', () => {
    const cfg = buildPoolConfig({
      DATABASE_URL: 'postgresql://u:p@pooler.supabase.com:5432/postgres',
      DATABASE_CA_CERT: CA,
    });
    expect(cfg.ssl).toEqual({ ca: CA, rejectUnauthorized: true });
  });

  it('con CA, saca sslmode de la URL: si no, pg la prioriza y pisa la CA', () => {
    const cfg = buildPoolConfig({
      DATABASE_URL: 'postgresql://u:p@pooler.supabase.com:5432/postgres?sslmode=require&application_name=portafolio',
      DATABASE_CA_CERT: CA,
    });
    expect(cfg.connectionString).not.toContain('sslmode');
    expect(cfg.connectionString).toContain('application_name=portafolio');
  });

  it('acepta la CA con los saltos de línea escapados (así la pegan los paneles)', () => {
    const cfg = buildPoolConfig({
      DATABASE_URL: 'postgresql://u:p@h:5432/db',
      DATABASE_CA_CERT: CA.replace(/\n/g, '\\n'),
    });
    expect((cfg.ssl as { ca: string }).ca).toBe(CA);
  });
});

describe('parseTrustProxy', () => {
  it('por defecto confía en un proxy (nginx del compose)', () => {
    expect(parseTrustProxy(undefined)).toBe(1);
  });

  it('acepta la cantidad de saltos (Vercel + Render son dos)', () => {
    expect(parseTrustProxy('2')).toBe(2);
    expect(parseTrustProxy('0')).toBe(0);
  });

  it('un valor inválido corta el arranque en vez de adivinar', () => {
    expect(() => parseTrustProxy('true')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy('-1')).toThrow(/TRUST_PROXY/);
    expect(() => parseTrustProxy('1.5')).toThrow(/TRUST_PROXY/);
  });
});

describe('resolveMigrationsDir', () => {
  it('MIGRATIONS_DIR manda cuando está definida', () => {
    expect(resolveMigrationsDir({ MIGRATIONS_DIR: '/app/database/migrations' }))
      .toBe('/app/database/migrations');
  });

  it('sin MIGRATIONS_DIR apunta a database/migrations de este repo', () => {
    const dir = resolveMigrationsDir({});
    expect(dir).toBe(path.resolve(__dirname, '../../database/migrations'));
    expect(fs.existsSync(path.join(dir, '001_init.sql'))).toBe(true);
  });
});
