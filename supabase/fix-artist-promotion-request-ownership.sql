-- Correct artist ownership validation for paid song-promotion requests.
-- A request must reference a live/approved track that belongs to the same
-- artist profile being submitted. This prevents an artist from attaching
-- another artist's approved track to their own promotion request.

drop policy if exists "artists create own promotion requests"
on public.studio_promotion_requests;

create policy "artists create own promotion requests"
on public.studio_promotion_requests
for insert
to authenticated
with check (
  exists (
    select 1
    from public.studio_artists a
    where a.id = studio_promotion_requests.artist_id
      and a.owner_user_id = (select auth.uid())
  )
  and exists (
    select 1
    from public.studio_tracks t
    where t.id = studio_promotion_requests.track_id
      and t.artist_id = studio_promotion_requests.artist_id
      and t.status = 'approved'
  )
);
