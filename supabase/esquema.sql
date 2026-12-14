-- Pocket Vet · esquema de Supabase
-- Se pega una vez en Supabase → SQL Editor → Run. Se puede volver a correr sin romper nada.

-- 1) Datos de cada cuenta: perfil de la mascota, libreta y contactos, como JSON.
create table if not exists public.datos (
  user_id     uuid not null default auth.uid() references auth.users on delete cascade,
  clave       text not null check (clave in ('perfil', 'libreta', 'contactos')),
  valor       jsonb not null,
  actualizado timestamptz not null default now(),
  primary key (user_id, clave)
);
alter table public.datos enable row level security;

drop policy if exists "ver lo propio" on public.datos;
drop policy if exists "crear lo propio" on public.datos;
drop policy if exists "editar lo propio" on public.datos;
drop policy if exists "borrar lo propio" on public.datos;
create policy "ver lo propio" on public.datos for select to authenticated using (user_id = auth.uid());
create policy "crear lo propio" on public.datos for insert to authenticated with check (user_id = auth.uid());
create policy "editar lo propio" on public.datos for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar lo propio" on public.datos for delete to authenticated using (user_id = auth.uid());
revoke all on public.datos from anon;
grant select, insert, update, delete on public.datos to authenticated;

-- 2) Visitas: las anota la función de Netlify /api/visita (IP y ubicación aproximada).
--    Desde la app se pueden agregar, pero nadie puede leerlas por la API pública:
--    solo tú, desde el panel de Supabase o Torre de Control.
create table if not exists public.visitas (
  id          bigint generated always as identity primary key,
  creado      timestamptz not null default now(),
  ip          text check (length(ip) <= 64),
  pais        text check (length(pais) <= 8),
  region      text check (length(region) <= 80),
  ciudad      text check (length(ciudad) <= 80),
  ruta        text check (length(ruta) <= 120),
  origen      text check (length(origen) <= 200),
  dispositivo text check (length(dispositivo) <= 300),
  app         boolean not null default false,
  usuario     uuid
);
create index if not exists visitas_creado on public.visitas (creado desc);
alter table public.visitas enable row level security;

drop policy if exists "anotar visitas" on public.visitas;
create policy "anotar visitas" on public.visitas for insert to anon, authenticated with check (true);
revoke all on public.visitas from anon, authenticated;
grant insert on public.visitas to anon, authenticated;

-- 3) Borrar la cuenta desde la app (lo exigen Google Play y la ley de datos personales).
--    Borra al usuario y, en cascada, todos sus datos.
create or replace function public.borrar_mi_cuenta()
returns void
language sql
security definer
set search_path = ''
as $$
  delete from auth.users where id = auth.uid();
$$;
revoke all on function public.borrar_mi_cuenta() from public, anon;
grant execute on function public.borrar_mi_cuenta() to authenticated;
