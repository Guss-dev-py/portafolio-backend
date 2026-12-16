import { Pool, type PoolConfig } from 'pg';

/**
 * Supabase (y cualquier Postgres administrado) firma sus certificados con una
 * CA propia que no está en el store del sistema. Con `sslmode=require`, `pg`
 * verifica contra el store y la conexión falla; apagar la verificación
 * (`no-verify`) la haría vulnerable a un MITM. DATABASE_CA_CERT trae el PEM de
 * esa CA y la conexión se verifica contra ella.
 *
 * `pg` le da prioridad a los parámetros de la URL sobre la config, así que con
 * CA se saca `sslmode` de la URL: si no, pisaría el `ssl` de acá.
 */
export function buildPoolConfig(env: NodeJS.ProcessEnv): PoolConfig {
  const connectionString = env.DATABASE_URL;
  const rawCa = env.DATABASE_CA_CERT;
  if (!rawCa || !connectionString) return { connectionString };

  // Los paneles de Render y Vercel guardan una sola línea: se acepta el PEM
  // con los saltos escapados como `\n`.
  const ca = rawCa.replace(/\\n/g, '\n');

  const url = new URL(connectionString);
  for (const param of ['sslmode', 'sslrootcert', 'sslcert', 'sslkey', 'uselibpqcompat']) {
    url.searchParams.delete(param);
  }

  return {
    connectionString: url.toString(),
    ssl: { ca, rejectUnauthorized: true },
  };
}

const pool = new Pool(buildPoolConfig(process.env));

// Un error en un cliente idle emite 'error' en el pool; sin listener,
// Node mata el proceso entero.
pool.on('error', (err) => {
  console.error('Error en cliente idle de pg:', err.message);
});

export default pool;
