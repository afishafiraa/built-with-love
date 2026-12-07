import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeInviteRef } from '../shared/invite-ref.mjs';
import { resolveStoryChapters } from '../src/lib/story.ts';
import { checkInQrUrl, codeFromQr } from '../src/lib/checkin-qr.ts';
import { clampGuestCount } from '../src/lib/rsvp-allowance.ts';

test('English story falls back to the couple Indonesian story instead of fake placeholder text', () => {
  const cfg = {
    story1Year: '2022',
    story1Title: 'Kenalan di Bandung',
    story1Body: 'Pertemuan singkat di acara sahabat menjadi awal percakapan panjang.',
    story1TitleEn: '',
    story1BodyEn: '',
    story2Year: '2025',
    story2Title: 'Lamaran',
    story2Body: 'Keluarga bertemu di rumah.',
    story2TitleEn: 'Engagement Day',
    story2BodyEn: 'Both families met warmly at home.',
    story3Year: '',
    story3Title: '',
    story3Body: '',
    story3TitleEn: '',
    story3BodyEn: '',
    story4Year: '',
    story4Title: '',
    story4Body: '',
    story4TitleEn: '',
    story4BodyEn: ''
  };

  const idChapters = resolveStoryChapters(cfg, 'id');
  assert.equal(idChapters.length, 2);
  assert.equal(idChapters[0].title, 'Kenalan di Bandung');

  const enChapters = resolveStoryChapters(cfg, 'en');
  assert.equal(enChapters.length, 2, 'deleted chapters 3 and 4 must stay hidden in English');
  assert.equal(enChapters[0].title, 'Kenalan di Bandung');
  assert.equal(enChapters[0].body, 'Pertemuan singkat di acara sahabat menjadi awal percakapan panjang.');
  assert.equal(enChapters[1].title, 'Engagement Day');
  assert.equal(enChapters[1].body, 'Both families met warmly at home.');
});

test('check-in QR URLs use opaque 6-character references instead of guessable guest slugs', () => {
  const ref = encodeInviteRef('12345678');
  const qrUrl = checkInQrUrl('https://hanif-afi.my.id', '12345678', 'budi-santoso');
  assert.equal(qrUrl, `https://hanif-afi.my.id/checkin?g=${encodeURIComponent('ref:' + ref)}`);
  assert.equal(qrUrl.includes('budi-santoso'), false);
});

test('codeFromQr resolves direct ref: parameters, QR URLs, invitation URLs, and legacy slugs while rejecting invalid refs', () => {
  const ref = encodeInviteRef('12345678');
  assert.equal(codeFromQr(`ref:${ref}`, 'https://hanif-afi.my.id'), `ref:${ref}`);
  assert.equal(codeFromQr(`ref:${ref.toLowerCase()}`, 'https://hanif-afi.my.id'), `ref:${ref}`);
  assert.equal(codeFromQr(`https://hanif-afi.my.id/checkin?g=ref%3A${ref}`, 'https://hanif-afi.my.id'), `ref:${ref}`);
  assert.equal(codeFromQr(`https://hanif-afi.my.id/?to=Budi+Santoso&ref=${ref}`, 'https://hanif-afi.my.id'), `ref:${ref}`);
  assert.equal(codeFromQr('https://hanif-afi.my.id/checkin?g=budi-santoso-12345678', 'https://hanif-afi.my.id'), 'budi-santoso-12345678');
  assert.equal(codeFromQr('budi-santoso', 'https://hanif-afi.my.id'), 'budi-santoso');
  assert.equal(codeFromQr('ref:INVALID', 'https://hanif-afi.my.id'), '');
  assert.equal(codeFromQr('ref:000000', 'https://hanif-afi.my.id'), '');
});

test('RSVP guest count stays flexible up to 2 guests even when initial quota is 1', () => {
  assert.equal(clampGuestCount(2), 2);
  assert.equal(clampGuestCount(1), 1);
  assert.equal(clampGuestCount(0), 1);
  assert.equal(clampGuestCount(3), 2);
});
