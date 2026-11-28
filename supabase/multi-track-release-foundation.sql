-- AfroVibez Studio: grouped releases foundation (additive, backwards-compatible).
-- Apply only to the dedicated Studio Supabase project: mjidrcyjpldhsywpqzxt.
-- Existing studio_tracks remain the public/listener-facing track records.
-- Each legacy track is backfilled into its own one-track studio_releases parent.

begin;

create table if not exists public.studio_releases (
  id uuid primary key default gen_random_uuid(),
  artist_id uuid not null references public.studio_artists(id) on delete cascade,
  title text not null,
  release_type text not null check (release_type in ('Single','EP','Album','Mixtape','Compilation')),
  genre text,
  language text,
  artwork_path text,
  release_date date,
  description text,
  label_name text,
  upc text,
  status text not null default 'draft' check (status in ('draft','pending','approved','rejected','revoked','deleted')),
  review_note text,
  submitted_at timestamptz,
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id),
  approved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.studio_tracks
  drop constraint if exists studio_tracks_release_type_check;
alter table public.studio_tracks
  add constraint studio_tracks_release_type_check
  check (release_type in ('Single','EP','Album','Mixtape','Compilation'));

alter table public.studio_tracks
  add column if not exists release_id uuid references public.studio_releases(id) on delete cascade,
  add column if not exists track_number integer,
  add column if not exists duration_seconds integer;

create index if not exists studio_releases_artist_created_idx
  on public.studio_releases(artist_id, created_at desc);
create index if not exists studio_releases_status_idx
  on public.studio_releases(status);
create index if not exists studio_tracks_release_order_idx
  on public.studio_tracks(release_id, track_number);

-- Preserve every existing song and its approval history as a one-track release.
-- Generate a stable one-to-one map first; this avoids ambiguous joins when two
-- legacy tracks share a title and timestamp.
create temporary table studio_legacy_release_map (
  track_id uuid primary key,
  release_id uuid not null unique
) on commit drop;

insert into studio_legacy_release_map(track_id, release_id)
select id, gen_random_uuid()
from public.studio_tracks
where release_id is null;

insert into public.studio_releases (
  id, artist_id, title, release_type, genre, language, artwork_path,
  release_date, description, label_name, upc, status, review_note,
  submitted_at, reviewed_at, reviewed_by, approved_at, created_at, updated_at
)
select
  m.release_id, t.artist_id, coalesce(nullif(btrim(t.title),''),'Untitled release'),
  'Single', t.genre, t.language, t.artwork_path,
  t.release_date, t.description, t.label_name, t.upc, t.status, t.review_note,
  t.submitted_at, t.reviewed_at, t.reviewed_by, t.approved_at, t.created_at, t.updated_at
from public.studio_tracks t
join studio_legacy_release_map m on m.track_id = t.id;

update public.studio_tracks t
set release_id = m.release_id, track_number = 1
from studio_legacy_release_map m
where t.id = m.track_id;

alter table public.studio_tracks alter column release_id set not null;

alter table public.studio_releases enable row level security;
grant select, insert, update on public.studio_releases to authenticated;
revoke all on public.studio_releases from anon;
grant select (id, artist_id, title, release_type, genre, language, artwork_path, release_date, status, approved_at) on public.studio_releases to anon;
revoke all on public.studio_releases from anon;
grant select (id, artist_id, title, release_type, genre, language, artwork_path, release_date, status, approved_at) on public.studio_releases to anon;

drop policy if exists "artists and admins read permitted grouped releases" on public.studio_releases;
create policy "artists and admins read permitted grouped releases"
on public.studio_releases for select to authenticated
using (
  exists (
    select 1 from public.studio_artists a
    where a.id = studio_releases.artist_id and a.owner_user_id = (select auth.uid())
  )
  or exists (
    select 1 from public.studio_profiles p
    where p.id = (select auth.uid()) and p.role = 'admin'
  )
);

drop policy if exists "public can read approved grouped releases" on public.studio_releases;
create policy "public can read approved grouped releases"
on public.studio_releases for select to anon
using (status = 'approved');

drop policy if exists "artists create own grouped releases" on public.studio_releases;
create policy "artists create own grouped releases"
on public.studio_releases for insert to authenticated
with check (
  exists (
    select 1 from public.studio_artists a
    where a.id = studio_releases.artist_id and a.owner_user_id = (select auth.uid())
  )
  and status in ('draft','pending')
);

drop policy if exists "artists update own unsubmitted grouped releases" on public.studio_releases;
create policy "artists update own unsubmitted grouped releases"
on public.studio_releases for update to authenticated
using (
  status in ('draft','rejected')
  and exists (
    select 1 from public.studio_artists a
    where a.id = studio_releases.artist_id and a.owner_user_id = (select auth.uid())
  )
)
with check (
  status in ('draft','pending','rejected')
  and exists (
    select 1 from public.studio_artists a
    where a.id = studio_releases.artist_id and a.owner_user_id = (select auth.uid())
  )
);

drop policy if exists "admins review grouped releases" on public.studio_releases;
create policy "admins review grouped releases"
on public.studio_releases for update to authenticated
using (
  exists (select 1 from public.studio_profiles p where p.id = (select auth.uid()) and p.role = 'admin')
)
with check (
  exists (select 1 from public.studio_profiles p where p.id = (select auth.uid()) and p.role = 'admin')
);

-- Track order must be positive when supplied. Keep NULL for legacy rows only
-- if an earlier migration could not associate a track with a parent.
alter table public.studio_tracks
  drop constraint if exists studio_tracks_track_number_positive;
alter table public.studio_tracks
  add constraint studio_tracks_track_number_positive
  check (track_number is not null and track_number > 0);



create or replace function public.enforce_studio_release_requirements()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $function$
declare ar record; missing text[]:=array[]::text[];
begin
 if new.status not in ('pending','approved') then return new; end if;
 select * into ar from public.studio_artists where id=new.artist_id;
 if not found then raise exception 'Artist profile required'; end if;
 if nullif(trim(ar.stage_name),'') is null then missing:=array_append(missing,'stage name'); end if;
 if nullif(trim(ar.artist_type),'') is null then missing:=array_append(missing,'artist type'); end if;
 if nullif(trim(ar.country),'') is null or nullif(trim(ar.city),'') is null then missing:=array_append(missing,'artist location'); end if;
 if nullif(trim(ar.bio),'') is null or nullif(trim(ar.avatar_path),'') is null or nullif(trim(ar.contact_email),'') is null or ar.profile_consent is not true then missing:=array_append(missing,'complete artist profile and consent'); end if;
 if nullif(trim(new.title),'') is null or nullif(trim(new.genre),'') is null then missing:=array_append(missing,'track title and genre'); end if;
 if new.release_type not in ('Single','EP','Album','Mixtape','Compilation') then missing:=array_append(missing,'valid release type'); end if;
 if nullif(trim(new.language),'') is null or new.release_date is null or nullif(trim(new.explicit_content),'') is null then missing:=array_append(missing,'language, date and explicit classification'); end if;
 if nullif(trim(new.audio_path),'') is null or nullif(trim(new.artwork_path),'') is null then missing:=array_append(missing,'audio and artwork'); end if;
 if nullif(trim(new.producers),'') is null and nullif(trim(new.songwriters),'') is null and nullif(trim(new.composers),'') is null then missing:=array_append(missing,'one production/songwriting/composer credit'); end if;
 if new.rights_confirmed is not true or new.metadata_confirmed is not true then missing:=array_append(missing,'rights and metadata confirmations'); end if;
 if cardinality(missing)>0 then raise exception 'Cannot submit: %',array_to_string(missing,', '); end if;
 if new.status='pending' and new.submitted_at is null then new.submitted_at=now(); end if;
 return new;
end $function$;

create or replace function public.admin_review_studio_release(
  p_release_id uuid, p_status text, p_review_note text default null
) returns jsonb
language plpgsql security definer set search_path = public, private
as $function$
declare r public.studio_releases%rowtype; changed_count integer;
begin
  if not private.is_studio_admin() then raise exception 'Administrator access required'; end if;
  if p_status not in ('approved','rejected') then raise exception 'Review status must be approved or rejected'; end if;
  select * into r from public.studio_releases where id=p_release_id for update;
  if not found then raise exception 'Release not found'; end if;
  if r.status not in ('pending','rejected') then raise exception 'Only pending or previously rejected releases can be reviewed'; end if;
  update public.studio_releases set status=p_status, review_note=nullif(btrim(p_review_note),''), reviewed_at=now(), reviewed_by=auth.uid(), approved_at=case when p_status='approved' then now() else null end, updated_at=now() where id=p_release_id;
  update public.studio_tracks set status=p_status, review_note=nullif(btrim(p_review_note),''), reviewed_at=now(), reviewed_by=auth.uid(), approved_at=case when p_status='approved' then now() else null end, updated_at=now() where release_id=p_release_id;
  get diagnostics changed_count = row_count;
  if changed_count=0 then raise exception 'This release has no tracks to review'; end if;
  return jsonb_build_object('release_id',p_release_id,'status',p_status,'tracks_updated',changed_count);
end $function$;
revoke all on function public.admin_review_studio_release(uuid,text,text) from public, anon;
grant execute on function public.admin_review_studio_release(uuid,text,text) to authenticated;

grant select (release_id, track_number) on public.studio_tracks to anon, authenticated;

drop policy if exists "artists delete own empty grouped releases" on public.studio_releases;
create policy "artists delete own empty grouped releases"
on public.studio_releases for delete to authenticated
using (
 status in ('draft','pending','rejected')
 and exists(select 1 from public.studio_artists a where a.id=studio_releases.artist_id and a.owner_user_id=(select auth.uid()))
 and not exists(select 1 from public.studio_tracks t where t.release_id=studio_releases.id)
);


commit;
