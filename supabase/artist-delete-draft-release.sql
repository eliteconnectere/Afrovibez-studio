create or replace function public.artist_delete_studio_release(p_release_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $function$
declare release_row public.studio_releases; owner_id uuid;
begin
  if auth.uid() is null then return false; end if;
  select * into release_row from public.studio_releases where id=p_release_id for update;
  if not found or release_row.status <> 'draft' then return false; end if;
  select owner_user_id into owner_id from public.studio_artists where id=release_row.artist_id;
  if owner_id is null or owner_id <> auth.uid() then return false; end if;
  update public.studio_tracks set status='deleted',updated_at=now()
    where release_id=p_release_id and artist_id=release_row.artist_id and status<>'deleted';
  update public.studio_releases set status='deleted',updated_at=now()
    where id=p_release_id and artist_id=release_row.artist_id and status='draft';
  return found;
end
$function$;
revoke all on function public.artist_delete_studio_release(uuid) from public, anon;
grant execute on function public.artist_delete_studio_release(uuid) to authenticated;

create or replace function public.notify_studio_release_parent_status()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
declare owner_id uuid; title_text text; message_text text;
begin
  if new.status is not distinct from old.status or new.status='deleted' then return new; end if;
  select owner_user_id into owner_id from public.studio_artists where id=new.artist_id;
  if owner_id is null then return new; end if;
  title_text:=case new.status when 'approved' then 'Release approved' when 'rejected' then 'Release needs changes' when 'revoked' then 'Release publication revoked' when 'pending' then 'Release returned to review' else 'Release status updated' end;
  message_text:=case new.status
    when 'approved' then 'Congratulations! “'||coalesce(new.title,'Your release')||'” has been approved on AfroVibez after review.'
    when 'rejected' then '“'||coalesce(new.title,'Your release')||'” needs changes. Management note: '||coalesce(nullif(btrim(new.review_note),''),'Please review your submission.')
    when 'revoked' then '“'||coalesce(new.title,'Your release')||'” has been removed from public playback.'
    when 'pending' then '“'||coalesce(new.title,'Your release')||'” is back in the review queue.'
    else '“'||coalesce(new.title,'Your release')||'” status is now '||new.status end;
  insert into public.studio_notifications(user_id,title,message) values(owner_id,title_text,message_text);
  return new;
end
$function$;

create or replace function public.notify_studio_release_status()
returns trigger language plpgsql security definer set search_path=public,pg_temp
as $function$
declare owner_id uuid; title_text text; message_text text;
begin
  if new.status is not distinct from old.status or new.status='deleted' then return new; end if;
  if new.release_id is not null and exists(select 1 from public.studio_releases r where r.id=new.release_id and r.status=new.status and r.reviewed_at is not null and r.reviewed_at>=now()-interval '1 minute') then return new; end if;
  select owner_user_id into owner_id from public.studio_artists where id=new.artist_id;
  if owner_id is null then return new; end if;
  title_text:=case new.status when 'approved' then 'Song approved' when 'rejected' then 'Song needs changes' when 'revoked' then 'Song publication revoked' when 'pending' then 'Song returned to review' else 'Song status updated' end;
  message_text:=case new.status
    when 'approved' then 'Congratulations! “'||coalesce(new.title,'Your song')||'” has been approved on AfroVibez after review.'
    when 'rejected' then '“'||coalesce(new.title,'Your song')||'” needs changes. Management note: '||coalesce(nullif(btrim(new.review_note),''),'Please review your submission.')
    when 'revoked' then '“'||coalesce(new.title,'Your song')||'” has been removed from public playback.'
    when 'pending' then '“'||coalesce(new.title,'Your song')||'” is back in the review queue.'
    else '“'||coalesce(new.title,'Your song')||'” status is now '||new.status end;
  insert into public.studio_notifications(user_id,title,message) values(owner_id,title_text,message_text);
  return new;
end
$function$;
revoke all on function public.notify_studio_release_parent_status() from public,anon,authenticated;
revoke all on function public.notify_studio_release_status() from public,anon,authenticated;
