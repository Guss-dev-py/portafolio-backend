# Architecture Decision Records — backend

Decisiones de arquitectura del portfolio que viven en este repo (API, base y despliegue). Las de la interfaz están en [portafolio-frontend/docs/adr](https://github.com/Guss-dev-py/portafolio-frontend/tree/main/docs/adr); la numeración es una sola para los dos repos.

Los 0004–0006 se escribieron el 2026-07-29, cuando el proyecto era un monorepo: donde dicen `backend/src/…`, hoy es `src/…` en la raíz de este repo.

| # | Decisión | Estado |
|---|---|---|
| [0004](0004-soft-delete-de-mensajes.md) | Papelera para mensajes, borrado duro para proyectos | aceptada |
| [0005](0005-login-fallback-por-env.md) | Login con fallback a variables de entorno | aceptada |
| [0006](0006-migraciones-idempotentes-al-arrancar.md) | Migraciones idempotentes aplicadas al arrancar el backend | aceptada |
| [0012](0012-dos-repositorios.md) | Backend y frontend en dos repositorios | aceptada |
| [0013](0013-produccion-vercel-render-supabase.md) | Producción en Vercel + Render + Supabase, con las imágenes en Postgres | aceptada, con revisión declarada |

## Cómo agregar uno

Numeración correlativa **compartida entre los dos repos** (el número siguiente es el más alto de cualquiera de los dos más uno), y siempre estas cuatro secciones: **Contexto** (qué fuerzas había en juego), **Decisión** (qué se hizo), **Fundamento** (por qué) y **Consecuencias** (lo bueno **y lo malo** — un ADR sin costos declarados no sirve). Sumar *Alternativas descartadas* cuando la opción rechazada sea la que un lector esperaría ver.

Escribir un ADR cuando la decisión sea **cara de revertir** o cuando alguien razonable, al leer el código, podría pensar que es un error.
