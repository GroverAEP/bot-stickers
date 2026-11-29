-- ============================================================================
-- Citeva-Bot · Datos iniciales (áreas, comandos, roles, planes y aristas)
-- Ejecutar después de `supabase/schema.sql`.
-- Es idempotente: puedes volver a ejecutarlo sin duplicar datos.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Áreas de comandos
-- ----------------------------------------------------------------------------
insert into areas (code, name, icon, description, position) values
  ('stickers',  'Stickers',              '🏷️', 'Stickers y Sound Stickers',                  1),
  ('downloads', 'Descargas y edición',   '📥', 'Descarga y edición de audio/video',           2),
  ('games',     'Juegos',                '🎮', 'Comandos de entretenimiento',                 3),
  ('ia',        'IA / Voz',              '🧠', 'Transcripción y generación de voz',           4),
  ('translate', 'Traducción',            '🌐', 'Traducción español ↔ inglés',                 5),
  ('access',    'Acceso',                '👥', 'Administración de usuarios por chat',          6),
  ('info',      'Información',           'ℹ️', 'Ayuda y estado del bot',                      7)
on conflict (code) do update set
  name        = excluded.name,
  icon        = excluded.icon,
  description = excluded.description,
  position    = excluded.position;

-- ----------------------------------------------------------------------------
-- Comandos (code = nombre sin prefijo)
-- ----------------------------------------------------------------------------
insert into commands (area_id, code, aliases, description, requires_media, owner_only)
select a.id, v.code, v.aliases, v.description, v.requires_media, v.owner_only
from (values
  ('stickers',  'sticker',  array['s']::text[],                          'Convierte imagen/video/GIF en sticker',            true,  false),
  ('stickers',  'mix',      array['sa','sticker-audio']::text[],         'Sound Sticker (sticker animado con audio)',        true,  false),
  ('stickers',  'mixlink',  array['mixurl','saurl']::text[],             'Sound Sticker desde un enlace o video citado',     false, false),
  ('stickers',  'mixcolor', array['mixc','coloraudio']::text[],          'Sound Sticker con ecualizador multicolor',         true,  false),

  ('downloads', 'audio',    array['mp3','tomp3','a']::text[],            'Extrae o descarga audio en MP3',                   false, false),
  ('downloads', 'video',    array['v','mp4']::text[],                    'Descarga video o convierte sticker a MP4',         false, false),
  ('downloads', 'mute',     array['silenciar','sin-audio']::text[],      'Elimina el audio de un video',                     true,  false),
  ('downloads', 'separar',  array['split']::text[],                      'Separa video en video mudo + MP3',                 true,  false),
  ('downloads', 'cv',       array['velocidad','speed']::text[],          'Cambia la velocidad de un video',                  true,  false),
  ('downloads', 'vimg',     array['imgvideo','fotoaudio']::text[],       'Une foto + audio en un video',                     true,  false),
  ('downloads', 'vaudio',   array['merge','fusionar']::text[],           'Fusiona o reemplaza el audio de un video',         true,  false),
  ('downloads', 'adub',     array['insertaraudio','iaudio']::text[],     'Inserta un audio en un punto/rango del video',     true,  false),
  ('downloads', 'vs',       array['vsa','desmix','stickervideo']::text[],'Extrae un Sound Sticker a MP4 con audio',          true,  false),
  ('downloads', 'toimg',    array['toimage','stickerimg']::text[],       'Convierte un sticker a imagen PNG',                true,  false),
  ('downloads', 'tovideo',  array['tomp4','tovid']::text[],              'Convierte un sticker a video MP4',                 true,  false),
  ('downloads', 'showme',   array['veruna','veronce','viewonce']::text[],'Recupera medios de una sola visualización',        false, false),

  ('games',     'dado',     array['dice']::text[],                       'Lanza dados',                                      false, false),
  ('games',     'moneda',   array['coin','caraocruz']::text[],           'Lanza una moneda',                                 false, false),
  ('games',     'ppt',      array['rps','piedrapapeltijera']::text[],    'Piedra, papel o tijera contra el bot',             false, false),

  ('ia',        'voz',      array['stt','transcribir','ia']::text[],     'Transcribe audio/video con IA',                    true,  false),
  ('ia',        'decir',    array['tts','hablar','vozgen']::text[],      'Genera una nota de voz desde texto',               false, false),
  ('ia',        'vld',      array['vocaloid','vozld']::text[],           'Nota de voz con perfil de personaje',              false, false),

  ('translate', 'traducir', array['tr','translate']::text[],             'Traduce español ↔ inglés',                         false, false),

  ('access',    'add_user',    array[]::text[],                          'Autoriza un usuario en el chat/grupo',             false, true),
  ('access',    'delete_user', array[]::text[],                          'Retira el acceso de un usuario',                   false, true),
  ('access',    'kick',        array['expulsar','ban']::text[],          'Encuesta para expulsar a un miembro del grupo',     false, true),

  ('info',      'help',     array['menu','ayuda','comandos']::text[],     'Muestra la lista de comandos',                     false, false)
) as v(area_code, code, aliases, description, requires_media, owner_only)
join areas a on a.code = v.area_code
on conflict (code) do update set
  area_id        = excluded.area_id,
  aliases        = excluded.aliases,
  description    = excluded.description,
  requires_media = excluded.requires_media,
  owner_only     = excluded.owner_only;

-- ----------------------------------------------------------------------------
-- Roles
-- ----------------------------------------------------------------------------
insert into roles (code, name, description, priority, is_system) values
  ('owner',  'Propietario', 'Dueño de la cuenta que ejecuta el bot', 100, true),
  ('admin',  'Administrador', 'Ayuda a administrar el bot',            80, false),
  ('member', 'Miembro',     'Usuario con acceso estándar',             20, false),
  ('guest',  'Invitado',    'Acceso básico de consulta y juegos',       0, false)
on conflict (code) do update set
  name        = excluded.name,
  description = excluded.description,
  priority    = excluded.priority,
  is_system   = excluded.is_system;

-- ----------------------------------------------------------------------------
-- Planes (con límites y validaciones)
-- ----------------------------------------------------------------------------
insert into plans (code, name, description, price, currency, rank, is_active, limits, validations) values
  ('free', 'Gratis', 'Acceso básico', 0, 'USD', 0, true,
    '{"max_sticker_seconds": 30, "max_downloads_day": 10, "max_games_day": 50}'::jsonb,
    '{"require_active_subscription": false}'::jsonb),
  ('pro', 'Pro', 'Acceso ampliado', 4.99, 'USD', 10, true,
    '{"max_sticker_seconds": 300, "max_downloads_day": 100, "max_games_day": 500}'::jsonb,
    '{"require_active_subscription": true}'::jsonb),
  ('premium', 'Premium', 'Acceso completo', 9.99, 'USD', 20, true,
    '{"max_sticker_seconds": 600, "max_downloads_day": -1, "max_games_day": -1}'::jsonb,
    '{"require_active_subscription": true}'::jsonb)
on conflict (code) do update set
  name        = excluded.name,
  description = excluded.description,
  price       = excluded.price,
  currency    = excluded.currency,
  rank        = excluded.rank,
  is_active   = excluded.is_active,
  limits      = excluded.limits,
  validations = excluded.validations;

-- ----------------------------------------------------------------------------
-- Aristas: área → comando
-- ----------------------------------------------------------------------------
insert into graph_edges (from_type, from_id, to_type, to_id, relation)
select 'area', c.area_id, 'command', c.id, 'contains'
from commands c
where c.area_id is not null
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Aristas: rol → área (qué áreas concede cada rol)
-- ----------------------------------------------------------------------------
insert into graph_edges (from_type, from_id, to_type, to_id, relation)
select 'role', r.id, 'area', a.id, 'grants_area'
from (values
  ('owner',  'stickers'), ('owner',  'downloads'), ('owner',  'games'),
  ('owner',  'ia'),       ('owner',  'translate'), ('owner',  'access'), ('owner', 'info'),
  ('admin',  'stickers'), ('admin',  'downloads'), ('admin',  'games'),
  ('admin',  'ia'),       ('admin',  'translate'), ('admin',  'info'),
  ('member', 'stickers'), ('member', 'downloads'), ('member', 'games'),
  ('member', 'ia'),       ('member', 'translate'), ('member', 'info'),
  ('guest',  'games'),    ('guest',  'translate'), ('guest',  'info')
) as m(role_code, area_code)
join roles r on r.code = m.role_code
join areas a on a.code = m.area_code
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Aristas: plan → área (qué áreas incluye cada plan)
-- ----------------------------------------------------------------------------
insert into graph_edges (from_type, from_id, to_type, to_id, relation)
select 'plan', p.id, 'area', a.id, 'includes_area'
from (values
  ('free',    'games'), ('free',    'translate'), ('free',    'info'),
  ('pro',     'stickers'), ('pro',     'downloads'), ('pro', 'games'),
  ('pro',     'ia'),       ('pro',     'translate'), ('pro', 'info'),
  ('premium', 'stickers'), ('premium', 'downloads'), ('premium', 'games'),
  ('premium', 'ia'),       ('premium', 'translate'), ('premium', 'access'), ('premium', 'info')
) as m(plan_code, area_code)
join plans p on p.code = m.plan_code
join areas a on a.code = m.area_code
on conflict do nothing;

-- ----------------------------------------------------------------------------
-- Ejemplos de uso (descomenta y ajusta a tus usuarios reales)
-- ----------------------------------------------------------------------------
-- Asignar rol y plan a un usuario:
-- insert into graph_edges (from_type, from_id, to_type, to_id, relation)
-- select 'user', u.id, 'role', r.id, 'has_role'
-- from app_users u, roles r
-- where u.phone = '51999999999' and r.code = 'member'
-- on conflict do nothing;
--
-- insert into graph_edges (from_type, from_id, to_type, to_id, relation)
-- select 'user', u.id, 'plan', p.id, 'subscribed_to'
-- from app_users u, plans p
-- where u.phone = '51999999999' and p.code = 'pro'
-- on conflict do nothing;
--
-- Restringir un comando a un plan mínimo:
-- update commands set min_plan = 'pro' where code = 'vld';
--
-- Verificar si un usuario puede ejecutar un comando:
-- select fn_user_can_run_command((select id from app_users where phone = '51999999999'), 'mix');
