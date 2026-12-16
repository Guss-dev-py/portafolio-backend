# ADR 0013 — Producción en Vercel + Render + Supabase, con las imágenes en Postgres

- **Estado:** aceptada, con revisión declarada
- **Fecha de la decisión:** 2026-12-16

## Contexto

Hasta acá el portfolio corría con `docker compose` en un VPS (nginx + API + Postgres + backups). El objetivo es publicarlo en servicios administrados y gratuitos: el frontend en Vercel y la API en Render.

El plan gratis de Render tiene tres límites que pegan directo en este proyecto ([docs de Render](https://render.com/docs/free)):

1. **El servicio se duerme** tras 15 minutos sin tráfico y tarda hasta un minuto en despertar.
2. **La Postgres gratis vence a los 30 días** y no tiene backups.
3. **El disco no persiste**: todo lo que el backend escribe en el filesystem se pierde al dormirse, reiniciarse o redesplegar. Ahí vivían las imágenes que se suben desde el admin (`/app/uploads`).

## Decisión

- **Frontend en Vercel**, sirviendo el `dist/` de Vite. `vercel.json` hace lo que hacía nginx: reenvía `/api/*` al backend (rewrite externo, mismo origen para el navegador), fallback de SPA, `X-Robots-Tag` en `/admin` y caché larga en `/assets/`.
- **API en Render** (plan free, runtime Docker, región Virginia), definida en `render.yaml`.
- **Base en Supabase** (Postgres administrado que no vence), en `us-east-1`, al lado de Render. Conexión por el *session pooler* (IPv4) con el certificado verificado contra la CA de Supabase (`DATABASE_CA_CERT`).
- **Las imágenes van a una tabla `images` (`bytea`)**, migración 006. `GET /api/uploads/:archivo` las sirve desde la base con `Cache-Control: public, max-age=31536000, immutable`; lo que quedó en disco de antes se sigue sirviendo como respaldo.
- **El resto de `/api` sale `no-store`** por defecto (`noStoreByDefault`).
- `TRUST_PROXY` configurable: 1 con nginx, 2 con Vercel → Render.

## Fundamento

- **Imágenes en la base y no en un bucket:** son pocas (una por proyecto) y livianas (webp de ~10 KB, máximo 1200 px). Un bucket (R2, Supabase Storage) suma una cuenta, un SDK y un secreto más para guardar decenas de KB. La base ya está y ya tiene backups en Supabase.
- **La caché inmutable compensa que Render se duerma:** Vercel respeta el `Cache-Control` de los rewrites externos, así que cada imagen se pide a Render una sola vez y después sale del CDN.
- **`no-store` por defecto** porque ese mismo CDN guardaría cualquier respuesta con headers de caché: una respuesta del admin no puede terminar ahí.
- **CA propia en vez de `sslmode=no-verify`:** `pg` trata `require` como `verify-full`, y el pooler de Supabase firma con una CA propia. Apagar la verificación abriría la puerta a un MITM.

## Consecuencias

- **Bueno:** cero costo; ningún dato depende de un disco efímero; el mismo código corre en Docker y en producción.
- **Malo:** **el primer visitante después de 15 minutos espera hasta un minuto** a que despierte la API (los proyectos y el estado laboral salen de ella). Se mitiga con un monitor externo que pegue a `/api/health` cada 5–10 minutos (UptimeRobot o cron-job.org); un servicio despierto todo el mes entra en las 750 h gratis de Render.
- **Malo:** las imágenes en `bytea` engordan los dumps de la base. Con decenas de imágenes no importa; si el admin empezara a subir cientos, mover la tabla a un bucket es una migración acotada (el GET ya está aislado en `routes/uploads.ts`).
- **Malo:** Render puede suspender un servicio gratis con mucho tráfico saliente, y "acceder a una base externa" es uno de sus ejemplos. Con el tráfico de un portfolio no debería pasar; si pasa, la salida es el plan Starter.
- **Malo:** sin `preDeployCommand` en el plan gratis, el contenido inicial no se carga solo: `npm run seed` se corre una vez contra Supabase.
- **Revisión declarada:** si el portfolio empieza a recibir tráfico real (búsquedas laborales activas), el tiempo de despertar es lo primero que hay que medir. Opciones: el monitor de arriba, Render Starter, o mover la API a un VPS con el compose que ya existe.
