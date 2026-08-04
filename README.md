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
nueva levanta con la sección de proyectos vacía — la base es un volumen de
Docker y no viaja con el repo.

`database/seed/` cubre esa diferencia:

| Archivo | Qué es |
|---|---|
| `projects.sql` | Los proyectos que se muestran en la sección 02, con `ON CONFLICT DO NOTHING` |
| `uploads/*.webp` | Las imágenes que esos registros referencian |

`deploy.sh` lo aplica **solo si la tabla `projects` está vacía**, así que un
stack en uso nunca se pisa. Las imágenes se copian al volumen `uploads`, que es
donde escribe el admin al subir una desde el panel. `SKIP_SEED=1` lo desactiva.

Deliberadamente **no** incluye `messages`, `audit_log` ni `admin_users`: son
datos privados y no tienen por qué viajar en el repo.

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
