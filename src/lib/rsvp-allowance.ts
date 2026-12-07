export function normalizeSeatAllowance(invited: unknown): 1 | 2 {
  return Number(invited) === 1 ? 1 : 2;
}

/**
 * RSVP guest count stays flexible (1 or 2 people) regardless of the organizer's
 * initial seat estimate (`invited`), so guests are never blocked from bringing a partner.
 */
export function clampGuestCount(guests: unknown): number {
  const numeric = Number(guests) || 1;
  return Math.min(2, Math.max(1, Math.trunc(numeric)));
}
