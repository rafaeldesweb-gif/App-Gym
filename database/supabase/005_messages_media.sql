-- Medios adjuntos de los mensajes privados. Ejecutar después de 002_private_media.sql.
begin;

update storage.buckets
set allowed_mime_types = array[
    'image/jpeg', 'image/png', 'image/webp',
    'audio/webm', 'audio/ogg', 'audio/mpeg', 'audio/mp4', 'audio/wav',
    'video/mp4', 'video/webm'
]
where id = 'gym-private';

commit;
