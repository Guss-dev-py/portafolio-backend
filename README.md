# Portafolio — Backend e infraestructura

API en Node + Express + TypeScript sobre PostgreSQL del portfolio de Augusto
Freire, y el `docker-compose.yml` que levanta el stack completo.

El frontend vive en su propio repositorio:
[portafolio-frontend](https://github.com/Guss-dev-py/portafolio-frontend).
**No hace falta clonarlo a mano** — `deploy.sh` lo trae solo.

---

## Levantarlo

**Requisitos:** Docker con el plugin `compose`, y git. No hace falta Node.

```bash
git clone https://github.com/Guss-dev-py/portafolio-backend.git
cd portafolio-backend
./deploy.sh
```

Eso es todo. El script clona el repo del frontend, construye las dos imágenes y
levanta los cuatro servicios.

En la primera corrida crea el `.env`: genera solo los secretos
(`POSTGRES_PASSWORD`, `JWT_SECRET`) y pregunta lo mínimo que no puede adivinar —
puerto, usuario y password del admin, y dominio. El hash bcrypt lo calcula
adentro del contenedor, así que no hay que instalar Node ni escapar los `$` a
mano.

**La API key de Resend es opcional**: se omite con Enter. Sin ella el formulario
de contacto sigue funcionando y los mensajes se leen en `/admin/mensajes`; lo
único que no pasa es la notificación por email.

- Portfolio: `http://localhost:8080`
- Admin: `http://localhost:8080/admin/login`

Una instalación nueva arranca **con los proyectos ya cargados**: el script
aplica `database/seed/` cuando la base está vacía. Ver
[Contenido inicial](#contenido-inicial).

El mismo comando sirve para actualizar: `git pull && ./deploy.sh`. Es
idempotente — si ya existe el `.env` lo respeta y no vuelve a preguntar nada.
Termina recién cuando `/api/health` responde `db:ok` **atravesando nginx**, que
es el mismo camino que usa el navegador; si falla, imprime los logs del backend
y sale con código distinto de cero.

```bash
ENV_FILE=.env.prod ./deploy.sh                       # otro archivo de entorno
SKIP_BUILD=1 ./deploy.sh                             # levantar sin reconstruir
FRONTEND_CONTEXT=../portafolio-frontend ./deploy.sh  # usar un checkout local del frontend
FRONTEND_REF=alguna-rama ./deploy.sh                 # construir otra rama del frontend
SKIP_SEED=1 ./deploy.sh                              # no cargar el contenido inicial
docker compose logs -f                               # seguir los logs
docker compose down                                  # parar todo
```

---

## Producción: Vercel + Render + Supabase

El frontend va a Vercel, la API a Render (plan gratis) y la base a Supabase. Por
qué así, y qué se resigna: [ADR 0013](docs/adr/0013-produccion-vercel-render-supabase.md).

```
Navegador → Vercel (SPA + CDN) → /api/* (rewrite) → Render (API) → Supabase (Postgres)
```

El navegador habla con un solo dominio: Vercel reenvía `/api` a Render, así que
no hay CORS de por medio y las imágenes (`/api/uploads/*`, caché inmutable)
quedan en el CDN de Vercel aunque Render esté dormido.

### 1. Supabase (la base)

1. Crear un proyecto en **us-east-1** (la misma zona que Render Virginia).
2. **Connect → Session pooler**: copiar la URI (puerto 5432; sirve por IPv4, la
   conexión directa de Supabase es solo IPv6). Sacarle `?sslmode=...` si lo trae.
3. **Settings → Database → SSL Configuration → Download certificate**: ese PEM
   es `DATABASE_CA_CERT`. Con él la conexión verifica el certificado en vez de
   aceptar cualquiera.

### 2. Render (la API)

1. **New → Blueprint** y elegir este repo: lee `render.yaml`.
2. Completar las variables que pide (las que tienen `sync: false`):

   | Variable | Valor |
   |---|---|
   | `DATABASE_URL` | la URI del session pooler, sin `sslmode` |
   | `DATABASE_CA_CERT` | el PEM; se puede pegar en una línea con los saltos como `\n` |
   | `ADMIN_USERNAME` | el usuario del panel |
   | `ADMIN_PASSWORD_HASH` | `node -e "require('bcrypt').hash('LA_PASSWORD',12).then(console.log)"` (sin escapar los `$`) |
   | `CORS_ORIGIN` | el dominio de Vercel, sin barra final |
   | `RESEND_API_KEY` / `RECIPIENT_EMAIL` | o `re_sin_configurar` / cualquier mail si todavía no hay Resend |

   `JWT_SECRET` lo genera Render; `PORT` y `TRUST_PROXY` vienen fijos en el blueprint.
3. Al primer arranque el backend crea las tablas (migraciones). Después, **una
   vez**, cargar los proyectos desde tu máquina:

   ```bash
   npm ci && npm run build
   DATABASE_URL='…' DATABASE_CA_CERT="$(cat prod-ca-2021.crt)" npm run seed
   ```

4. Anotar la URL del servicio (`https://portafolio-backend.onrender.com` si el
   nombre estaba libre). Si es otra, actualizarla en el `vercel.json` del frontend.

### 3. Vercel (el frontend)

Importar [portafolio-frontend](https://github.com/Guss-dev-py/portafolio-frontend):
detecta Vite solo. Variable de entorno: `VITE_SITE_URL` = el dominio público
(canonical, Open Graph y sitemap salen de ahí). `VITE_API_URL` no hace falta: en
producción el default es `/api`.

### 4. Después del primer deploy

- **Que no se duerma:** un monitor gratis (UptimeRobot o cron-job.org) que pegue
  a `https://<tu-dominio>/api/health` cada 5–10 minutos. Un servicio despierto
  todo el mes entra en las 750 h gratis de Render.
- **Comprobar `TRUST_PROXY`:** entrar al admin y mirar `/admin/logs`: el login
  tiene que mostrar **tu** IP. Si muestra una IP de Vercel, subir `TRUST_PROXY`
  a 3; si muestra una que no es la tuya pero tampoco de Vercel, bajarlo a 1.
- **Migrar datos del VPS viejo**, si hace falta: `pg_dump --data-only` de
  `projects`, `messages` y `site_settings`, restaurar en Supabase, y
  `npm run seed -- import-images <volumen uploads>` para las imágenes.

---

## Los dos repositorios

| Repo | Qué tiene |
|---|---|
| **portafolio-backend** (este) | API Express, migraciones, `docker-compose.yml`, `deploy.sh`, E2E |
| **portafolio-frontend** | SPA React + Vite, su `Dockerfile` y el `nginx.conf` |

`deploy.sh` clona el frontend en `./frontend/` para darle al compose un build
context local. Ese directorio está en `.gitignore`: es un artefacto de build, no
código de este repo. Para trabajar en los dos a la vez, apuntá el script a tu
checkout con `FRONTEND_CONTEXT`.

---

## Servicios

```
Browser → nginx :8080 → /api/* → backend:3001 → postgres:5432
                      → /*     → SPA (fallback a index.html)
```

Los cuatro servicios están en la red `portafolio` y se ven por DNS interno.
**Ninguno corre como root:**

| Servicio | Usuario | Notas |
|---|---|---|
| `frontend` | `nginx` (101) | Imagen `nginx-unprivileged`: el master tampoco es root. Escucha en 8080 fijo; `FRONTEND_PORT` elige el puerto del host, así que `FRONTEND_PORT=80` sigue siendo válido |
| `backend` | `node` (1000) | |
| `postgres` | `postgres` (70) | La imagen oficial baja sola los privilegios |
| `db-backup` | `postgres` (70) | `pg_dump` periódico con rotación |

Un init container (`init-perms`) corre una vez antes que el resto para
normalizar el dueño de los volúmenes: los creados cuando los servicios eran root
quedaron `root:root` y un contenedor no-root no puede escribir ahí.

El backend y Postgres se publican solo en `127.0.0.1` — el tráfico público entra
por nginx. En un VPS eso evita exponer la API sin proxy.

Todas las imágenes son alpine. El frontend es multi-stage: `node:20-alpine`
compila y `nginx-alpine` sirve, así que los `node_modules` no viajan (**76 MB**
la imagen final).

---

## Contenido inicial

Las migraciones crean el **esquema**, no el contenido. Sin esto, una instalación
nueva levanta con la sección de proyectos vacía.

`database/seed/` cubre esa diferencia:

| Archivo | Qué es |
|---|---|
| `projects.sql` | Los proyectos que se muestran en la sección 02, con `ON CONFLICT DO NOTHING` |
| `uploads/*.webp` | Las imágenes que esos registros referencian |

Lo carga el propio backend (`src/utils/seed.ts`), **solo si la tabla `projects`
está vacía**, así que un stack en uso nunca se pisa. Las imágenes van a la tabla
`images`, igual que las que se suben desde el admin. El mismo comando sirve en
Docker y contra Supabase:

```bash
npm run build && npm run seed                    # local o contra Supabase (lee DATABASE_URL)
docker compose exec backend node dist/scripts/seed.js seed   # lo que corre deploy.sh
npm run seed -- import-images /ruta/a/uploads    # pasar a la base un volumen viejo
```

`deploy.sh` lo corre solo; `SKIP_SEED=1` lo desactiva. Deliberadamente **no**
incluye `messages`, `audit_log` ni `admin_users`: son datos privados.

Para regenerarlo desde una base con contenido:

```bash
docker compose exec -T postgres pg_dump -U portfolio_user -d portfolio \
  --data-only --column-inserts --table=projects --no-owner | grep '^INSERT'
```

Y copiar las imágenes que los registros referencien a `database/seed/uploads/`.

---

## Base de datos

Migraciones numeradas en `database/migrations/`. El backend corre
`runMigrations()` al arrancar y aplica las pendientes dentro de una transacción,
registrándolas en `schema_migrations`. **Reiniciar el contenedor alcanza para
aplicar una migración nueva** — escribilas idempotentes (`IF NOT EXISTS`), porque
`docker-entrypoint-initdb.d` puede haber aplicado las primeras al crear el
volumen.

Tablas: `projects`, `messages`, `admin_users`, `site_settings`, `audit_log`.
IDs UUID.

```bash
# Aplicar una migración sin reiniciar (no recrear el volumen en producción):
docker exec -i portafolio-backend-postgres-1 psql -U portfolio_user -d portfolio \
  < database/migrations/006_xyz.sql
```

---

## Desarrollo local

**Requisitos:** Node 20+ y PostgreSQL 14+.

```bash
cp .env.example.dev .env   # completar las variables
npm install
npm run dev                # → http://localhost:3001 (aplica migraciones al arrancar)
```

```bash
npm run build     # tsc → dist/
npm test          # vitest --run
```

`.env.example` es el del stack completo (lo usa `deploy.sh`).
`.env.example.dev` es el del backend corriendo suelto.

---

## E2E

`e2e/` es un paquete aparte. Necesita el stack levantado.

```bash
cd e2e && npm install && npx playwright install chromium   # solo la primera vez
E2E_ADMIN_USER=... E2E_ADMIN_PASS=... npm test
```

Los flujos públicos corren siempre; el flujo admin completo (login → crear
proyecto → verlo público → borrar) solo si están las dos variables.
`E2E_BASE_URL` cambia el destino (default `http://localhost:8080`).

**`npm install` no trae el binario del navegador**: sin
`npx playwright install chromium` todos los tests fallan con "Executable doesn't
exist", que parece un error de código y no lo es.

El rate limiter del login es de 10 intentos / 15 min y la automatización lo
dispara fácil (`docker compose restart backend` lo limpia).

---

## Rotación de secretos

```bash
./infra/rotate-secrets.sh
```

Rota `JWT_SECRET` siempre (invalida las sesiones admin activas) y opcionalmente
el password de Postgres, el del admin y la API key de Resend. Deja un backup del
`.env` antes de tocar nada y verifica el health check al final.
