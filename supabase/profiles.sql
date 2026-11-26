-- iCook: Profile, Profilbilder und Rezept-Ersteller:innen.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und mit "Run" ausführen
-- (nachdem schema.sql schon ausgeführt wurde). Mehrfaches Ausführen schadet nicht.

-- ---------- Profile: eines pro Konto, für alle sichtbar, nur selbst änderbar ----------
-- Die E-Mail-Adresse steht bewusst NICHT hier drin – Profile sind öffentlich.
create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 200),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists profiles_display_name_idx on public.profiles (lower(display_name));

alter table public.profiles enable row level security;
drop policy if exists "icook profiles: alle lesen" on public.profiles;
drop policy if exists "icook profiles: eigenes anlegen" on public.profiles;
drop policy if exists "icook profiles: eigenes ändern" on public.profiles;
create policy "icook profiles: alle lesen"      on public.profiles for select to anon, authenticated using (true);
create policy "icook profiles: eigenes anlegen" on public.profiles for insert to authenticated with check (auth.uid() = id);
create policy "icook profiles: eigenes ändern"  on public.profiles for update to authenticated using (auth.uid() = id) with check (auth.uid() = id);

-- Name für neue Konten: der bei der Registrierung angegebene Anzeigename, sonst "Koch" + Kürzel
create or replace function public.icook_default_name(meta jsonb, uid uuid) returns text
language sql immutable set search_path = '' as $$
  select left(coalesce(nullif(btrim(meta ->> 'display_name'), ''), 'Koch ' || substr(uid::text, 1, 4)), 40)
$$;

-- Bei jeder Registrierung automatisch ein Profil anlegen
create or replace function public.icook_handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, public.icook_default_name(new.raw_user_meta_data, new.id))
  on conflict (id) do nothing;
  return new;
exception when others then
  return new; -- Registrierung nie am Profil scheitern lassen; die App legt es notfalls selbst an
end $$;

drop trigger if exists icook_on_auth_user_created on auth.users;
create trigger icook_on_auth_user_created
  after insert on auth.users
  for each row execute function public.icook_handle_new_user();

-- Profile für Konten, die es schon vor diesem Update gab
insert into public.profiles (id, display_name)
select id, public.icook_default_name(raw_user_meta_data, id) from auth.users
on conflict (id) do nothing;

-- ---------- Rezepte: wer hat es erstellt? ----------
-- Wird von der Datenbank selbst gesetzt (angemeldete Person beim Anlegen) und kann danach
-- nicht mehr geändert werden. Rezepte ohne Anmeldung angelegt haben keine Ersteller:in.
alter table public.recipes add column if not exists created_by uuid references auth.users (id) on delete set null;

create or replace function public.icook_recipe_owner() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := auth.uid();
  else
    new.created_by := old.created_by;
  end if;
  return new;
end $$;

drop trigger if exists icook_recipe_owner on public.recipes;
create trigger icook_recipe_owner
  before insert or update on public.recipes
  for each row execute function public.icook_recipe_owner();

-- ---------- Profilbilder: für alle sichtbar, jede:r nur im eigenen Ordner ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 2097152, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

drop policy if exists "icook avatars: alle lesen" on storage.objects;
drop policy if exists "icook avatars: eigene hochladen" on storage.objects;
drop policy if exists "icook avatars: eigene löschen" on storage.objects;
create policy "icook avatars: alle lesen" on storage.objects for select to anon, authenticated
  using (bucket_id = 'avatars');
create policy "icook avatars: eigene hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy "icook avatars: eigene löschen" on storage.objects for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------- Live-Updates auch für Profile ----------
do $$
begin
  alter publication supabase_realtime add table public.profiles;
exception when duplicate_object then null;
end $$;
