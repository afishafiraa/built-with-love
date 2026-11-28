begin;

alter table public.guests
  add column if not exists show_wedding_gift boolean not null default true;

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
      'rsvp', v_guest.rsvp,
      'guests', v_guest.guest_count,
      'showWeddingGift', v_guest.show_wedding_gift
    )
  );
end;
$$;

revoke all on function public.invitation_bootstrap(text) from public, anon, authenticated;
grant execute on function public.invitation_bootstrap(text) to service_role;

commit;
