import assert from 'node:assert/strict';
import { test } from 'node:test';
import { DEFAULT_GUEST_INVITED, GUEST_SIDES, PAGE_SIZES, filterGuests } from '../src/lib/dashboard-guests.ts';
import { hardResetConfig, removeBuiltinTrack, softResetConfig, visibleBuiltinTracks } from '../src/lib/studio-state.ts';
import { DEFAULT_CONFIG } from '../src/config/invitation.ts';

test('Dashboard constants enforce Pihak CPP/CPW categories, 10/30/50 page sizes, and auto-default 2 seats', () => {
  assert.deepEqual(GUEST_SIDES, ['Pihak CPP', 'Pihak CPW']);
  assert.deepEqual(PAGE_SIZES, [10, 30, 50]);
  assert.equal(DEFAULT_GUEST_INVITED, 2);
});

test('filterGuests filters by Pihak CPP/CPW and Sudah RSVP status independently and in combination', () => {
  const guests = [
    { id: 'g1', inviteToken: '11111111', name: 'Rahmat', category: 'Pihak CPP', invited: 2, rsvp: 'yes' },
    { id: 'g2', inviteToken: '22222222', name: 'Sinta', category: 'Pihak CPW', invited: 2, rsvp: 'no' },
    { id: 'g3', inviteToken: '33333333', name: 'Dimas', category: 'Pihak CPP', invited: 1, rsvp: '' },
    { id: 'g4', inviteToken: '44444444', name: 'Nadia', category: 'Pihak CPW', invited: 2, rsvp: '' }
  ];

  // Sudah RSVP includes both 'yes' and 'no'
  assert.deepEqual(
    filterGuests(guests, { query: '', side: 'all', status: 'has-rsvp' }).map(g => g.id),
    ['g1', 'g2']
  );

  // Pihak CPP only
  assert.deepEqual(
    filterGuests(guests, { query: '', side: 'Pihak CPP', status: 'all' }).map(g => g.id),
    ['g1', 'g3']
  );

  // Combined: Pihak CPW + Belum RSVP
  assert.deepEqual(
    filterGuests(guests, { query: '', side: 'Pihak CPW', status: 'pending-rsvp' }).map(g => g.id),
    ['g4']
  );
});

test('Studio softResetConfig restores last published config while hardResetConfig restores initial template', () => {
  const published = { ...DEFAULT_CONFIG, groomName: 'Hanif', brideName: 'Afi', deletedBuiltinTracks: ['/audio/ArianaGrande-POV.mp3'] };
  const publishedJson = JSON.stringify(published);

  const soft = softResetConfig(publishedJson);
  assert.equal(soft.groomName, 'Hanif');
  assert.equal(soft.brideName, 'Afi');
  assert.deepEqual(soft.deletedBuiltinTracks, ['/audio/ArianaGrande-POV.mp3']);

  const hard = hardResetConfig();
  assert.equal(hard.groomName, DEFAULT_CONFIG.groomName);
  assert.deepEqual(hard.deletedBuiltinTracks, []);
});

test('removeBuiltinTrack hides built-in tracks and clears musicUrl if the removed track was active', () => {
  const activeCfg = {
    ...DEFAULT_CONFIG,
    musicUrl: '/audio/ArianaGrande-POV.mp3',
    musicTitle: 'pov — Ariana Grande',
    deletedBuiltinTracks: []
  };
  const updated = removeBuiltinTrack(activeCfg, '/audio/ArianaGrande-POV.mp3');
  assert.deepEqual(updated.deletedBuiltinTracks, ['/audio/ArianaGrande-POV.mp3']);
  assert.equal(updated.musicUrl, '');
  assert.equal(updated.musicTitle, '');

  const remaining = visibleBuiltinTracks(updated);
  assert.equal(remaining.some(t => t.value === '/audio/ArianaGrande-POV.mp3'), false);
  assert.equal(remaining.some(t => t.value === '/audio/NadinAmizah-Ah.mp3'), true);
});
