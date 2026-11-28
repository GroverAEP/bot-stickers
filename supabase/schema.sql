-- ============================================================================
-- Citeva-Bot · Esquema de base de datos para Supabase (PostgreSQL)
-- ----------------------------------------------------------------------------
-- Modelo de GRAFO para administrar usuarios, roles, áreas de comandos y planes.
--
--   Nodos:    user · role · area · command · plan
--   Aristas:  has_role · subscribed_to · grants_area · grants_command ·
--             includes_role · includes_area · includes_command · contains
--
-- Ejecuta este archivo en Supabase → SQL Editor (o con `supabase db push`).
-- Después ejecuta `supabase/seed.sql` para cargar áreas, comandos y planes.
-- ============================================================================

create extension if not exists pgcrypto;

-- ----------------------------------------------------------------------------
-- 1. Nodos (tablas de dominio)
-- ----------------------------------------------------------------------------

-- Áreas que agrupan comandos (stickers, descargas, juegos, IA, etc.).
create table if not exists areas (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  icon        text,
  description text,
  position    int  not null default 0,
  enabled     boolean not null default true,
  created_at  timestamptz not null default now()
);

-- Comandos del bot. `code` es el nombre sin el prefijo (ej. "mix").
create table if not exists commands (
  id             uuid primary key default gen_random_uuid(),
  area_id        uuid references areas(id) on delete set null,
  code           text not null unique,
  aliases        text[] not null default '{}',
  description    text,
  requires_media boolean not null default false,
  owner_only     boolean not null default false,
  enabled        boolean not null default true,
  min_plan       text,                 -- código de plan mínimo (opcional)
  meta           jsonb not null default '{}'::jsonb,
  created_at     timestamptz not null default now()
);

-- Roles y su jerarquía (mayor priority = más permisos).
create table if not exists roles (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  description text,
  priority    int  not null default 0,
  is_system   boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Planes comerciales y sus límites/validaciones.
create table if not exists plans (
  id          uuid primary key default gen_random_uuid(),
  code        text not null unique,
  name        text not null,
  description text,
  price       numeric(10,2) not null default 0,
  currency    text not null default 'USD',
  rank        int  not null default 0,   -- usado por `commands.min_plan`
  is_active   boolean not null default true,
  limits      jsonb not null default '{}'::jsonb,
  validations jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);

-- Usuarios del bot. `auth_user_id` enlaza con Supabase Auth (auth.users.id).
create table if not exists app_users (
  id           uuid primary key default gen_random_uuid(),
  auth_user_id uuid unique,
  phone        text unique,
  display_name text,
  status       text not null default 'active'
               check (status in ('active', 'inactive', 'banned')),
  metadata     jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

-- ----------------------------------------------------------------------------
-- 2. Aristas del grafo
-- ----------------------------------------------------------------------------
-- Cualquier nodo puede apuntar a cualquier otro nodo. El tipo de nodo y la
-- relación están restringidos para mantener la integridad del grafo.
create table if not exists graph_edges (
  id         uuid primary key default gen_random_uuid(),
  from_type  text not null check (from_type in ('user', 'role', 'area', 'command', 'plan')),
  from_id    uuid not null,
  to_type    text not null check (to_type   in ('user', 'role', 'area', 'command', 'plan')),
  to_id      uuid not null,
  relation   text not null check (relation in (
               'has_role', 'subscribed_to',
               'grants_area', 'grants_command',
               'includes_role', 'includes_area', 'includes_command',
               'contains'
             )),
  weight     numeric not null default 1,
  metadata   jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (from_type, from_id, to_type, to_id, relation)
);

create index if not exists idx_edges_from on graph_edges (from_type, from_id, relation);
create index if not exists idx_edges_to   on graph_edges (to_type, to_id, relation);
create index if not exists idx_commands_area on commands (area_id);
create index if not exists idx_commands_min_plan on commands (min_plan);

-- ----------------------------------------------------------------------------
-- 3. Utilidades
-- ----------------------------------------------------------------------------

-- Mantiene `app_users.updated_at` al día.
create or replace function fn_touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_app_users_updated_at on app_users;
create trigger trg_app_users_updated_at
before update on app_users
for each row execute function fn_touch_updated_at();

-- Primer vecino de un nodo para una relación concreta.
create or replace function fn_neighbors(
  p_type text, p_id uuid, p_relation text
)
returns table (node_type text, node_id uuid)
language sql
stable
as $$
  select e.to_type, e.to_id
  from graph_edges e
  where e.from_type = p_type
    and e.from_id = p_id
    and e.relation = p_relation;
$$;

-- Recorrido genérico del grafo (hasta 12 saltos, sin bucles).
create or replace function fn_reachable(
  p_type text, p_id uuid, p_relation text, p_max_depth int default 12
)
returns table (node_type text, node_id uuid, depth int)
language sql
stable
as $$
  with recursive walk(node_type, node_id, depth) as (
    select e.to_type, e.to_id, 1
    from graph_edges e
    where e.from_type = p_type and e.from_id = p_id and e.relation = p_relation

    union

    select e.to_type, e.to_id, w.depth + 1
    from graph_edges e
    join walk w on e.from_type = w.node_type and e.from_id = w.node_id
    where w.depth < p_max_depth
  )
  select * from walk;
$$;

-- Plan activo de mayor rango al que está suscrito un usuario.
create or replace function fn_user_plan(p_user uuid)
returns plans
language sql
stable
as $$
  select p.*
  from graph_edges e
  join plans p on p.id = e.to_id
  where e.from_type = 'user'
    and e.from_id = p_user
    and e.to_type = 'plan'
    and e.relation = 'subscribed_to'
    and p.is_active
  order by p.rank desc
  limit 1;
$$;

-- Valor de un límite del plan del usuario (null = sin límite definido).
create or replace function fn_plan_limit(p_user uuid, p_key text)
returns numeric
language sql
stable
as $$
  select nullif(p.limits ->> p_key, '')::numeric
  from fn_user_plan(p_user) p;
$$;

-- ----------------------------------------------------------------------------
-- 4. Validación de permisos (recorrido del grafo)
-- ----------------------------------------------------------------------------
-- Un usuario puede ejecutar un comando si:
--   a) el comando está habilitado;
--   b) si es `owner_only`, tiene rol owner/admin;
--   c) si tiene `min_plan`, su plan alcanza el rango requerido;
--   d) existe un camino en el grafo:
--        user -[has_role|subscribed_to]-> (role|plan)
--        role/plan -[grants_area|includes_area|grants_command|includes_command]->
--        area/command, y area -[contains]-> command.
create or replace function fn_user_can_run_command(p_user uuid, p_command_code text)
returns boolean
language plpgsql
stable
as $$
declare
  v_command   commands;
  v_min_rank  int;
  v_user_rank int;
begin
  select * into v_command from commands where code = lower(p_command_code);
  if not found or not v_command.enabled then
    return false;
  end if;

  -- Rol owner/admin para comandos restringidos.
  if v_command.owner_only then
    if not exists (
      select 1
      from graph_edges e
      join roles r on r.id = e.to_id
      where e.from_type = 'user' and e.from_id = p_user
        and e.to_type = 'role' and e.relation = 'has_role'
        and r.code in ('owner', 'admin')
    ) then
      return false;
    end if;
  end if;

  -- Plan mínimo requerido por el comando.
  if v_command.min_plan is not null then
    select rank into v_min_rank
    from plans
    where code = v_command.min_plan and is_active;

    if v_min_rank is null then
      return false;
    end if;

    select max(p.rank) into v_user_rank
    from graph_edges e
    join plans p on p.id = e.to_id
    where e.from_type = 'user' and e.from_id = p_user
      and e.to_type = 'plan' and e.relation = 'subscribed_to'
      and p.is_active;

    if coalesce(v_user_rank, -1) < v_min_rank then
      return false;
    end if;
  end if;

  -- Camino de permisos en el grafo.
  return exists (
    with recursive reachable(node_type, node_id) as (
      -- Roles y plan del usuario.
      select e.to_type, e.to_id
      from graph_edges e
      where e.from_type = 'user' and e.from_id = p_user
        and e.relation in ('has_role', 'subscribed_to')

      union

      -- Concesiones e inclusiones (role → area/command, plan → ..., area → command).
      select e.to_type, e.to_id
      from graph_edges e
      join reachable r on e.from_type = r.node_type and e.from_id = r.node_id
      where e.relation in (
        'grants_area', 'grants_command',
        'includes_role', 'includes_area', 'includes_command',
        'contains'
      )
    )
    select 1
    from reachable r
    where r.node_type = 'command' and r.node_id = v_command.id
  );
end;
$$;

-- Lista de comandos que puede ejecutar un usuario (según rol y plan).
create or replace function fn_user_commands(p_user uuid)
returns table (code text)
language sql
stable
as $$
  select c.code
  from commands c
  where fn_user_can_run_command(p_user, c.code)
  order by c.code;
$$;

-- ----------------------------------------------------------------------------
-- 5. Vistas de consulta
-- ----------------------------------------------------------------------------

-- Catálogo legible de comandos con su área.
create or replace view v_command_catalog as
select
  c.code,
  c.aliases,
  c.description,
  c.requires_media,
  c.owner_only,
  c.enabled,
  c.min_plan,
  a.code as area_code,
  a.name as area_name,
  a.icon as area_icon
from commands c
left join areas a on a.id = c.area_id
order by a.position, c.code;

-- Vista legible de las aristas (con etiquetas de los nodos).
create or replace view v_graph as
select
  e.id,
  e.from_type,
  e.relation,
  e.to_type,
  coalesce(
    case e.from_type
      when 'user'    then (select display_name from app_users where id = e.from_id)
      when 'role'    then (select name         from roles     where id = e.from_id)
      when 'area'    then (select name         from areas     where id = e.from_id)
      when 'command' then (select code         from commands  where id = e.from_id)
      when 'plan'    then (select name         from plans     where id = e.from_id)
    end,
    e.from_id::text
  ) as from_label,
  coalesce(
    case e.to_type
      when 'user'    then (select display_name from app_users where id = e.to_id)
      when 'role'    then (select name         from roles     where id = e.to_id)
      when 'area'    then (select name         from areas     where id = e.to_id)
      when 'command' then (select code         from commands  where id = e.to_id)
      when 'plan'    then (select name         from plans     where id = e.to_id)
    end,
    e.to_id::text
  ) as to_label,
  e.weight,
  e.metadata
from graph_edges e;

-- ----------------------------------------------------------------------------
-- 6. Seguridad (RLS)
-- ----------------------------------------------------------------------------
alter table areas       enable row level security;
alter table commands    enable row level security;
alter table roles       enable row level security;
alter table plans       enable row level security;
alter table app_users   enable row level security;
alter table graph_edges enable row level security;

-- Catálogo público de lectura para usuarios autenticados.
drop policy if exists "areas_read"       on areas;
drop policy if exists "commands_read"    on commands;
drop policy if exists "roles_read"       on roles;
drop policy if exists "plans_read"       on plans;
drop policy if exists "edges_read"       on graph_edges;

create policy "areas_read"    on areas       for select to authenticated using (true);
create policy "commands_read" on commands    for select to authenticated using (true);
create policy "roles_read"    on roles       for select to authenticated using (true);
create policy "plans_read"    on plans       for select to authenticated using (true);
create policy "edges_read"    on graph_edges for select to authenticated using (true);

-- Cada usuario solo ve y edita su propia fila.
drop policy if exists "app_users_read_own"   on app_users;
drop policy if exists "app_users_insert_own" on app_users;
drop policy if exists "app_users_update_own" on app_users;

create policy "app_users_read_own" on app_users
  for select to authenticated
  using (auth_user_id = auth.uid());

create policy "app_users_insert_own" on app_users
  for insert to authenticated
  with check (auth_user_id = auth.uid());

create policy "app_users_update_own" on app_users
  for update to authenticated
  using (auth_user_id = auth.uid())
  with check (auth_user_id = auth.uid());

-- La escritura del catálogo (áreas, comandos, roles, planes, aristas) queda
-- reservada al `service_role` (omite RLS). Úsalo solo desde el servidor.
