-- iCook: Folgen mit Bestätigung + private Rezepte.
-- Einmal im Supabase-Dashboard unter "SQL Editor" einfügen und mit "Run" ausführen
-- (nach schema.sql und profiles.sql). Mehrfaches Ausführen schadet nicht.
--
-- Danach gilt:
--   * Rezepte anlegen nur mit Anmeldung; ändern und löschen nur die eigenen.
--   * Rezepte einer Person sehen nur sie selbst und bestätigte Follower.
--   * Rezepte ohne Ersteller:in (z. B. die Beispielrezepte) sehen alle – ändern kann sie niemand.

-- ---------- Folgen ----------
-- Eine Zeile pro Anfrage: follower_id möchte following_id folgen.
-- status 'pending' = angefragt, 'accepted' = bestätigt. Ablehnen/Entfolgen/Entfernen = Zeile löschen.
create table if not exists public.follows (
  follower_id uuid not null references auth.users (id) on delete cascade,
  following_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  primary key (follower_id, following_id),
  check (follower_id <> following_id)
);
create index if not exists follows_following_idx on public.follows (following_id, status);

alter table public.follows enable row level security;
drop policy if exists "icook follows: beteiligte lesen" on public.follows;
drop policy if exists "icook follows: selbst anfragen" on public.follows;
drop policy if exists "icook follows: anfrage annehmen" on public.follows;
drop policy if exists "icook follows: beteiligte löschen" on public.follows;
-- Wer wem folgt, sehen nur die beiden Beteiligten
create policy "icook follows: beteiligte lesen" on public.follows for select to authenticated
  using (auth.uid() = follower_id or auth.uid() = following_id);
-- Anfragen nur im eigenen Namen und immer erst als "angefragt"
create policy "icook follows: selbst anfragen" on public.follows for insert to authenticated
  with check (auth.uid() = follower_id and status = 'pending');
-- Annehmen darf nur die angefragte Person
create policy "icook follows: anfrage annehmen" on public.follows for update to authenticated
  using (auth.uid() = following_id)
  with check (auth.uid() = following_id and status = 'accepted');
-- Entfolgen, Anfrage zurückziehen, ablehnen, Follower entfernen
create policy "icook follows: beteiligte löschen" on public.follows for delete to authenticated
  using (auth.uid() = follower_id or auth.uid() = following_id);
-- Beim Annehmen dürfen nur Status und Zeitpunkt geändert werden, nicht die Personen
revoke update on public.follows from anon, authenticated;
grant update (status, responded_at) on public.follows to authenticated;
grant select, insert, delete on public.follows to authenticated;

-- ---------- Rezepte: neue Zugriffsregeln ----------
drop policy if exists "icook recipes: alle lesen" on public.recipes;
drop policy if exists "icook recipes: alle anlegen" on public.recipes;
drop policy if exists "icook recipes: alle ändern" on public.recipes;
drop policy if exists "icook recipes: alle löschen" on public.recipes;
drop policy if exists "icook recipes: sichtbare lesen" on public.recipes;
drop policy if exists "icook recipes: angemeldet anlegen" on public.recipes;
drop policy if exists "icook recipes: eigene ändern" on public.recipes;
drop policy if exists "icook recipes: eigene löschen" on public.recipes;

create policy "icook recipes: sichtbare lesen" on public.recipes for select to anon, authenticated
  using (
    created_by is null
    or created_by = auth.uid()
    or exists (
      select 1 from public.follows f
      where f.follower_id = auth.uid() and f.following_id = recipes.created_by and f.status = 'accepted'
    )
  );
-- created_by setzt der Trigger aus profiles.sql auf die angemeldete Person
create policy "icook recipes: angemeldet anlegen" on public.recipes for insert to authenticated
  with check (auth.uid() is not null and created_by = auth.uid());
create policy "icook recipes: eigene ändern" on public.recipes for update to authenticated
  using (created_by = auth.uid()) with check (created_by = auth.uid());
create policy "icook recipes: eigene löschen" on public.recipes for delete to authenticated
  using (created_by = auth.uid());

-- ---------- Rezeptfotos: hochladen nur mit Anmeldung ----------
drop policy if exists "icook images: alle hochladen" on storage.objects;
drop policy if exists "icook images: angemeldet hochladen" on storage.objects;
create policy "icook images: angemeldet hochladen" on storage.objects for insert to authenticated
  with check (bucket_id = 'recipe-images');
