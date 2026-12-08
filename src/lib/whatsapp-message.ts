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

export function formatReminderMessage(guestName: string, link: string, c: Pick<WeddingConfig, 'groomName' | 'brideName' | 'dateLabel' | 'dateLabelEn'>, lang: Lang) {
  if (lang === 'en') {
    const datePart = c.dateLabelEn?.trim() ? ` on ${c.dateLabelEn.trim()}` : '';
    return [
      'Dear ' + (guestName || 'Guest') + ',',
      '',
      `We hope you are doing well! As our wedding day${datePart} is approaching, we would love to kindly remind you to confirm your attendance (RSVP) via the link below so we can prepare the best welcome for you:`,
      '',
      link,
      '',
      'Thank you so much for your time, prayers, and warm wishes. We look forward to celebrating with you!',
      '',
      'Warm regards,',
      c.groomName + ' & ' + c.brideName + '🤍'
    ].join('\n');
  }
  const datePart = c.dateLabel?.trim() ? ` pada ${c.dateLabel.trim()}` : '';
  return [
    'Halo ' + (guestName || 'Bapak/Ibu/Saudara/i') + ',',
    '',
    'Assalamualaikum Warahmatullahi Wabarakatuh.',
    `Menjelang hari bahagia kami${datePart}, kami bermaksud mengingatkan kembali dengan hormat untuk mengisi konfirmasi kehadiran (RSVP) melalui link undangan berikut agar kami dapat mempersiapkan penyambutan dengan sebaik-baiknya:`,
    '',
    link,
    '',
    'Terima kasih banyak atas perhatian dan doa restunya. Sampai bertemu di hari bahagia kami!',
    '',
    'Hormat kami,',
    c.groomName + ' & ' + c.brideName + '🤍'
  ].join('\n');
}
