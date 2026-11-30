import type { Lang, WeddingConfig } from '../types';

export function formatInvitationMessage(guestName: string, link: string, c: WeddingConfig, lang: Lang) {
  if (lang === 'en') {
    return [
      'Dear ' + (guestName || 'Guest') + ',',
      '',
      'We are delighted to share the wonderful news of our upcoming wedding and would love to invite you to celebrate this special occasion with us.',
      '',
      '💍 ' + c.groomFull + ' & ' + c.brideFull,
      '',
      'For further details about our wedding, please visit our invitation below:',
      link,
      '',
      'It would be our greatest pleasure to have you join us as we begin this new chapter of our lives. Your presence, warm wishes, and blessings would mean so much to us.',
      '',
      'Thank you for being a part of our journey. We look forward to sharing this special moment with you.',
      '',
      'Warm regards,',
      c.groomName + ' & ' + c.brideName + '🤍'
    ].filter(line => line !== undefined).join('\n');
  }
  return [
    'Kepada Yth.',
    'Bapak/Ibu/Saudara/I',
    (guestName || 'Bapak/Ibu/Saudara/i'),
    '',
    'Assalamualaikum Warahmatullahi Wabarakatuh.',
    'Tanpa mengurangi rasa hormat, perkenankan kami mengundang Bapak/Ibu/Saudara/i untuk dapat hadir, dan memberikan doa restu pada acara pernikahan:',
    '',
    '💍 ' + c.groomFull + ' & ' + c.brideFull,
    '',
    'Berikut link undangan kami untuk info lengkap dari acara bisa kunjungi :',
    link,
    '',
    'Suatu kehormatan dan kebahagiaan bagi kami apabila Bapak/Ibu/Saudara/i beserta keluarga berkenan untuk dapat hadir dan memberikan doa restu kepada kami.',
    '',
    'Mohon maaf perihal undangan hanya di bagikan melalui pesan ini. Terima kasih banyak atas perhatiannya.',
    '',
    'Hormat kami,',
    c.groomName + ' & ' + c.brideName + '🤍',
    '',
    'Wassalamualaikum Warahmatullahi Wabarakatuh.'
  ].filter(line => line !== undefined).join('\n');
}
