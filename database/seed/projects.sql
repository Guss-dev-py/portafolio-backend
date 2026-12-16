-- Contenido público inicial del portfolio: los proyectos que se muestran en la
-- sección 02. Lo aplica deploy.sh SOLO cuando la tabla está vacía, así que un
-- stack en uso nunca se pisa; el ON CONFLICT es el segundo cinturón.
--
-- Esto NO es una migración: las migraciones definen el esquema y corren siempre,
-- este archivo es contenido y es opcional. Por eso vive en database/seed/ y no
-- en database/migrations/.
--
-- Las imágenes que referencian estos registros están en database/seed/uploads/
-- y deploy.sh las copia al volumen `uploads` en la misma corrida.
--
-- Para regenerarlo desde una base con contenido:
--   docker compose exec -T postgres pg_dump -U portfolio_user -d portfolio \
--     --data-only --column-inserts --table=projects --no-owner | grep '^INSERT'
--
-- Deliberadamente NO incluye messages, audit_log ni admin_users: son datos
-- privados y no tienen por qué viajar en el repo.

BEGIN;

INSERT INTO public.projects (id, name, description, technologies, url, image_url, image_alt, created_at, updated_at, repo_url, "position") VALUES ('0edda997-91a1-4376-a078-1c49b723818a', 'Gastos Familiares', 'App de finanzas para una familia de cinco personas no técnicas, en uso real desde su v1.0. Next.js con App Router y Server Components sobre Supabase: el acceso a los datos lo garantiza Postgres con Row Level Security, no la interfaz — una sesión sin perfil asociado no lee ni escribe nada. Seis migraciones SQL numeradas, el dashboard resuelto en una función de Postgres, y backups con pg_dump cuya restauración se verifica sola en una base descartable.', '{Next.js,TypeScript,Supabase,PostgreSQL,Tailwind,Vitest}', 'https://gestor-finanzas-hogar.vercel.app', '/api/uploads/1785387351833-026dac3a32f4.webp', 'Gráfico de dona: gasto mensual por categoría en Gastos Familiares', '2026-07-29 17:05:40.217667+00', '2026-07-30 04:56:16.940455+00', '', 1)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.projects (id, name, description, technologies, url, image_url, image_alt, created_at, updated_at, repo_url, "position") VALUES ('78891211-009b-436c-b1b7-f9adbbd59bc2', 'LV Nutrition', 'E-commerce de suplementación deportiva construido en equipo con otro desarrollador: catálogo con búsqueda, fichas de producto y derivación a WhatsApp para cerrar la venta. Next.js y TypeScript sobre Vercel, con tema claro/oscuro y catálogo administrable. Trabajé sobre el frontend; el repositorio es privado, pero la tienda está publicada y en uso.', '{Next.js,TypeScript,Vercel,"WhatsApp API"}', 'https://lvnutrition.store', '/api/uploads/1785387351901-6f31f37811fe.webp', 'Logo de LV Nutrition: hexágono verde con monograma blanco', '2026-07-29 17:05:40.293905+00', '2026-07-30 04:56:16.962904+00', '', 2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.projects (id, name, description, technologies, url, image_url, image_alt, created_at, updated_at, repo_url, "position") VALUES ('1445ce19-313f-4e8a-a6b5-505ff8d79958', 'Portafolio', 'Este mismo sitio, en dos repositorios: el front en React 19 y Vite; la API en Express, PostgreSQL y Zod, todo en Docker. Autenticación JWT con sesión deslizante que renueva el token antes de que venza, panel de administración con audit log y papelera, imágenes optimizadas con sharp y guardadas en la base, migraciones que se aplican solas al arrancar y backups rotados de Postgres. Más de 400 tests entre unitarios, de propiedades y end-to-end, con chequeo de accesibilidad WCAG 2.2 AA.', '{React,TypeScript,Node.js,Express,PostgreSQL,Docker,Nginx}', 'https://github.com/Guss-dev-py/portafolio-frontend', '/api/uploads/augusto-freire-portfolio.webp', 'Marca del portfolio: el wordmark AUGUSTO Freire. impreso sobre papel', '2026-07-29 17:05:40.371291+00', '2026-07-29 17:05:40.371291+00', 'https://github.com/Guss-dev-py/portafolio-backend', 3)
ON CONFLICT (id) DO NOTHING;

COMMIT;
