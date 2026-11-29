-- AfroVibez Studio native release rules.
-- Apply only to Studio Supabase project mjidrcyjpldhsywpqzxt.
-- Internal AfroVibez rules; these are not external streaming-service classifications.
begin;

alter table public.studio_tracks
  add column if not exists primary_artist_name text,
  add column if not exists duration_seconds integer;

update public.studio_tracks t
set primary_artist_name = coalesce(nullif(btrim(a.stage_name),''),'Unknown artist')
from public.studio_artists a
where a.id=t.artist_id and nullif(btrim(t.primary_artist_name),'') is null;

alter table public.studio_tracks
  drop constraint if exists studio_tracks_duration_nonnegative;
alter table public.studio_tracks
  add constraint studio_tracks_duration_nonnegative
  check (duration_seconds is null or duration_seconds > 0);

create index if not exists studio_tracks_release_artist_name_idx
  on public.studio_tracks(release_id, lower(primary_artist_name));

create or replace function public.validate_studio_release_package()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
declare
  track_count integer;
  distinct_artists integer;
begin
  if new.status not in ('pending','approved') then return new; end if;

  select count(*),
         count(distinct lower(btrim(coalesce(primary_artist_name,''))))
    into track_count, distinct_artists
  from public.studio_tracks
  where release_id=new.id and status in ('pending','approved');

  if track_count=0 then
    raise exception 'A release must contain at least one track.';
  elsif new.release_type='Single' and track_count<>1 then
    raise exception 'A Single release must contain exactly one track.';
  elsif new.release_type='EP' and (track_count<2 or track_count>6) then
    raise exception 'An EP must contain between 2 and 6 tracks.';
  elsif new.release_type='Album' and track_count<7 then
    raise exception 'An Album must contain at least 7 tracks.';
  elsif new.release_type='Mixtape' and track_count<2 then
    raise exception 'A Mixtape must contain at least 2 tracks.';
  elsif new.release_type='Compilation' and (track_count<2 or distinct_artists<2) then
    raise exception 'A Compilation must contain at least 2 tracks from at least 2 different primary artists.';
  end if;

  if exists (
    select 1 from public.studio_tracks t
    where t.release_id=new.id
      and t.status in ('pending','approved')
      and nullif(btrim(t.primary_artist_name),'') is null
  ) then
    raise exception 'Every track needs a primary artist name.';
  end if;
  return new;
end;
$$;

drop trigger if exists studio_release_package_guard on public.studio_releases;
create trigger studio_release_package_guard
before insert or update of status, release_type on public.studio_releases
for each row execute function public.validate_studio_release_package();

create or replace function public.enforce_studio_release_requirements()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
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
 if nullif(trim(new.primary_artist_name),'') is null then missing:=array_append(missing,'primary artist name'); end if;
 if new.rights_confirmed is not true or new.metadata_confirmed is not true then missing:=array_append(missing,'rights and metadata confirmations'); end if;
 if cardinality(missing)>0 then raise exception 'Cannot submit: %',array_to_string(missing,', '); end if;
 if new.status='pending' and new.submitted_at is null then new.submitted_at=now(); end if;
 return new;
end;
$$;

grant select (primary_artist_name, duration_seconds) on public.studio_tracks to anon, authenticated;

commit;
