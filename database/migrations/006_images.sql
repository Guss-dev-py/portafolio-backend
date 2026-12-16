-- 006: Imágenes de los proyectos guardadas en la base.
--
-- Antes iban al disco (volumen `uploads`). En Render free el disco no persiste:
-- cada reinicio o deploy borraba lo subido desde el admin. Son pocas y livianas
-- (webp de ~10 KB, máximo 1200 px), así que viven bien en Postgres. Ver ADR 0013.
--
-- `filename` es la clave que usa la URL pública (/api/uploads/<filename>); el
-- GET sólo acepta nombres con forma de slug, así que el VARCHAR(120) alcanza.
-- Lo que quedó en disco antes de esta migración se sigue sirviendo desde ahí.

CREATE TABLE IF NOT EXISTS images (
  filename   VARCHAR(120) PRIMARY KEY,
  content    BYTEA        NOT NULL,
  mime_type  VARCHAR(50)  NOT NULL DEFAULT 'image/webp',
  size_bytes INTEGER      NOT NULL CHECK (size_bytes > 0),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);
