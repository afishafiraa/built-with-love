import { useEffect, useState } from 'react';
import { currentInviteParam } from './invite';
import type { InviteParam } from './invite';
import { api, backendReady } from './api';
import { normalizeSeatAllowance } from './rsvp-allowance';
export { guestLink } from './invite';

type GuestStatus = 'none' | 'loading' | 'valid' | 'invalid' | 'error';
type GuestState = InviteParam & { name: string; status: GuestStatus; invited: 1 | 2; rsvp: 'yes' | 'no' | null; guests: number; showWeddingGift: boolean };

export const slug = (s: string) =>
  s.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .trim().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Names in the URL are labels; the verified record supplies the greeting. */
function readGuestParam(): GuestState {
  const parsed = currentInviteParam();
  // Do not infer/display a name from the URL before the token is verified.
  return {
    ...parsed,
    name: '',
    invited: 2,
    rsvp: null,
    guests: 0,
    showWeddingGift: false,
    status: parsed.supplied ? (parsed.key && backendReady ? 'loading' : 'invalid') : 'none'
  };
}

/**
 * The guest this link was made for. No name is inferred from the URL: the exact
 * name only appears after the server verifies the reference or legacy link.
 */
export function useGuest(track = true) {
  const [guest, setGuest] = useState(readGuestParam);
  useEffect(() => {
    if (!guest.key) return;
    if (!backendReady) return;
    let alive = true;
    const applyGuest = (g: Awaited<ReturnType<typeof api.bootstrap>>) => {
      if (!alive) return;
      if (g.guest?.name) {
        setGuest(cur => ({ ...cur, id: g.guest!.id, name: String(g.guest!.name),
          invited: normalizeSeatAllowance(g.guest!.invited),
          rsvp: g.guest!.rsvp === 'yes' || g.guest!.rsvp === 'no' ? g.guest!.rsvp : null,
          guests: Number(g.guest!.guests) || 0, showWeddingGift: g.guest!.showWeddingGift !== false, status: 'valid' }));
      } else setGuest(cur => ({ ...cur, id: '', inviteToken: '', name: '', invited: 2, rsvp: null, guests: 0, showWeddingGift: false, status: 'invalid' }));
    };
    api.bootstrap(guest.key)
      .then(g => {
        applyGuest(g);
        if (alive && g.guest?.name && track) api.track({ inviteKey: guest.key, event: 'open' });
      })
      .catch(() => { if (alive) setGuest(cur => ({ ...cur, status: 'error' })); });
    const onSynced = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== guest.key) return;
      api.refreshBootstrap(guest.key).then(applyGuest).catch(() => {});
    };
    window.addEventListener('wedding-rsvp-synced', onSynced);
    return () => { alive = false; window.removeEventListener('wedding-rsvp-synced', onSynced); };
  }, [guest.key, track]);
  return guest;
}
