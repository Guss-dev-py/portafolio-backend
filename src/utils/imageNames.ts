/**
 * Forma de los nombres de imagen que genera POST /api/uploads (slug + sufijo
 * aleatorio + .webp) y de las anteriores a la migración 006. Lo que no tenga
 * esta forma no es una imagen nuestra: el GET no consulta la base por ella y
 * la importación desde disco la ignora.
 */
export const SAFE_IMAGE_FILENAME = /^[a-z0-9][a-z0-9-]{0,110}\.webp$/;
