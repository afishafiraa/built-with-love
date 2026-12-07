begin;

-- 1. Include per-guest seat allowance (`invited`) in verified invitation bootstrap.
create or replace function public.invitation_bootstrap(p_invite_key text)
returns jsonb
language plpgsql
stable
set search_path = public
as $$
declare
  v_guest public.guests%rowtype;
  v_config jsonb;
begin
  select g.* into v_guest
  from public.guests g
  where p_invite_key = g.id || '-' || g.invite_token;

  if not found then
    return jsonb_build_object('config', null, 'guest', null);
  end if;

  select c.data into v_config from public.invitation_config c where c.id = 1;
  if not v_guest.show_wedding_gift then
    v_config := v_config - array[
      'bank1Name', 'bank1Acct', 'bank1Holder',
      'bank2Name', 'bank2Acct', 'bank2Holder',
      'giftAddressLabel', 'giftAddress', 'giftAddressHolder'
    ]::text[];
  end if;

  return jsonb_build_object(
    'config', v_config,
    'guest', jsonb_build_object(
      'id', v_guest.id,
      'name', v_guest.name,
      'invited', v_guest.invited,
      'rsvp', v_guest.rsvp,
      'guests', v_guest.guest_count,
      'showWeddingGift', v_guest.show_wedding_gift
    )
  );
end;
$$;

-- 2. Keep RSVP guest count flexible up to 2 people regardless of initial `invited` estimate.
create or replace function public.submit_rsvp(
  p_invite_key text,
  p_name text,
  p_rsvp text,
  p_guest_count integer
)
returns boolean
language plpgsql
set search_path = public
as $$
declare
  v_guest public.guests%rowtype;
begin
  if p_rsvp not in ('yes', 'no') or nullif(btrim(p_name), '') is null then
    raise exception 'invalid rsvp';
  end if;

  select g.* into v_guest
  from public.guests g
  where p_invite_key = g.id || '-' || g.invite_token
  for update;

  if not found then
    raise exception 'invalid invitation link';
  end if;

  if p_rsvp = 'yes' and (p_guest_count < 1 or p_guest_count > 2) then
    raise exception 'invalid guest count';
  end if;

  update public.guests g
  set rsvp = p_rsvp,
      guest_count = case when p_rsvp = 'yes' then p_guest_count else 0 end,
      opened_at = coalesce(g.opened_at, now())
  where g.id = v_guest.id;

  return true;
end;
$$;

-- 3. Return duplicate check-in state and first check-in timestamp atomically.
drop function if exists public.check_in_guest(text);
create function public.check_in_guest(p_guest_code text)
returns jsonb
language plpgsql
set search_path = public
as $$
declare
  v_guest public.guests%rowtype;
  v_now timestamptz := now();
begin
  select g.* into v_guest
  from public.guests g
  where g.id = p_guest_code or (g.id || '-' || g.invite_token) = p_guest_code
  for update;

  if not found then
    return jsonb_build_object('ok', false, 'alreadyCheckedIn', false, 'checkedInAt', null);
  end if;

  if v_guest.checked_in_at is null then
    update public.guests
    set checked_in_at = v_now
    where id = v_guest.id;
    return jsonb_build_object('ok', true, 'alreadyCheckedIn', false, 'checkedInAt', v_now);
  end if;

  return jsonb_build_object('ok', true, 'alreadyCheckedIn', true, 'checkedInAt', v_guest.checked_in_at);
end;
$$;

revoke all on function public.invitation_bootstrap(text) from public, anon, authenticated;
revoke all on function public.submit_rsvp(text, text, text, integer) from public, anon, authenticated;
revoke all on function public.check_in_guest(text) from public, anon, authenticated;

grant execute on function public.invitation_bootstrap(text) to service_role;
grant execute on function public.submit_rsvp(text, text, text, integer) to service_role;
grant execute on function public.check_in_guest(text) to service_role;

-- 4. Enforce 10 MB per-track limit and supported audio formats on invitation-audio bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'invitation-audio',
  'invitation-audio',
  true,
  10485760,
  array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/aac', 'video/mp4']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

commit;
