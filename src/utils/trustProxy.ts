/**
 * Cuántos proxies hay delante de Express. express-rate-limit identifica al
 * visitante por `req.ip`, y Express la saca de X-Forwarded-For contando estos
 * saltos desde la derecha. Si el número queda corto, todos los visitantes
 * comparten la IP del último proxy y los límites se vuelven globales; si queda
 * largo, un cliente puede falsear su IP con el header.
 *
 * - Docker (nginx → backend): 1, el default.
 * - Vercel → Render → backend: 2.
 */
export function parseTrustProxy(value: string | undefined): number {
  if (value === undefined || value === '') return 1;
  if (!/^\d+$/.test(value)) {
    throw new Error(`TRUST_PROXY debe ser un entero >= 0 (cantidad de proxies), no "${value}"`);
  }
  return Number(value);
}
