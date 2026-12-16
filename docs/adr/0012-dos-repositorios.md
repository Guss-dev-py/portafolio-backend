# ADR 0012 — Backend y frontend en dos repositorios

- **Estado:** aceptada
- **Fecha de la decisión:** 2026-08-04 (escrito retroactivamente el 2026-12-16)

## Contexto

Hasta agosto de 2026 el portfolio era un monorepo (`portafolio`) con `frontend/`, `backend/`, `database/` e `infra/`. Las dos mitades ya se construían y desplegaban por separado (una imagen cada una, unidas por el compose), y el plan era publicarlas en hostings distintos: la SPA en un CDN y la API en un servicio con Node.

## Decisión

Dos repositorios:

- **portafolio-backend**: API, migraciones, contenido inicial, `docker-compose.yml`, `deploy.sh`, E2E y `render.yaml`.
- **portafolio-frontend**: la SPA, su `Dockerfile`, el `nginx.conf` del stack Docker y el `vercel.json`.

`deploy.sh` sigue siendo un solo comando: clona el frontend en `./frontend/` (ignorado por git) o usa un checkout local con `FRONTEND_CONTEXT`.

## Fundamento

- Cada hosting (Vercel, Render) se conecta a un repo y redespliega en cada push. Con un monorepo hacía falta configurar `rootDir` y filtros de build en los dos para que un cambio de CSS no redesplegara la API.
- El historial de cada mitad queda legible por separado.

## Consecuencias

- **Bueno:** cada repo tiene su CI/CD natural en su hosting; los cambios de una mitad no disparan builds de la otra.
- **Malo:** un cambio de contrato de la API (por ejemplo un campo nuevo en `projects`) son dos commits en dos repos que hay que desplegar en orden: primero el backend.
- **Malo:** la numeración de ADRs es compartida entre los dos repos y hay que mirar los dos para elegir el número siguiente.
- **Lo que se perdió en la separación y se recuperó el 2026-12-16:** los ADRs (estaban trackeados en el monorepo y no pasaron a ninguno de los dos) y los documentos de trabajo locales (sistema de diseño, notas de producto), que ahora viven en cada copia de trabajo, fuera de git.
