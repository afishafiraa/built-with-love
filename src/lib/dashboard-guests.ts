import { encodeInviteRef } from '../../shared/invite-ref.mjs';
import type { Guest } from '../types';

export const GUEST_SIDES = ['Pihak CPP', 'Pihak CPW'] as const;
export type GuestSide = (typeof GUEST_SIDES)[number];
export type GuestSideFilter = 'all' | GuestSide;

export type GuestStatusFilter =
  | 'all'
  | 'has-rsvp'
  | 'pending-rsvp'
  | 'sent-pending-rsvp'
  | 'attending'
  | 'not-attending'
  | 'pending-sent'
  | 'sent'
  | 'checked-in';

export const PAGE_SIZES = [10, 30, 50] as const;
export const DEFAULT_GUEST_INVITED: 1 | 2 = 2;

function normalizeText(value: unknown): string {
  return String(value || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}

export function filterGuests<T extends Pick<Guest, 'id' | 'inviteToken' | 'name' | 'category' | 'phone' | 'rsvp' | 'waSentAt' | 'checkedInAt'>>(
  guests: T[],
  options: { query: string; side: GuestSideFilter; status: GuestStatusFilter }
): T[] {
  const needle = normalizeText(options.query);
  return guests.filter(g => {
    const haystack = normalizeText([
      g.name,
      g.phone,
      g.category,
      g.id,
      g.inviteToken,
      encodeInviteRef(g.inviteToken)
    ].join(' '));
    const matchesQuery = !needle || haystack.includes(needle);
    const matchesSide = options.side === 'all' || (g.category || '') === options.side;
    const hasRsvp = g.rsvp === 'yes' || g.rsvp === 'no';
    const matchesStatus =
      options.status === 'all'
      || (options.status === 'has-rsvp' && hasRsvp)
      || (options.status === 'pending-rsvp' && !hasRsvp)
      || (options.status === 'sent-pending-rsvp' && !!g.waSentAt && !hasRsvp)
      || (options.status === 'attending' && g.rsvp === 'yes')
      || (options.status === 'not-attending' && g.rsvp === 'no')
      || (options.status === 'pending-sent' && !g.waSentAt)
      || (options.status === 'sent' && !!g.waSentAt)
      || (options.status === 'checked-in' && !!g.checkedInAt);
    return matchesQuery && matchesSide && matchesStatus;
  });
}
