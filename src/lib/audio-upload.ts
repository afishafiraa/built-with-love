import { api } from './api';

export const MAX_AUDIO_BYTES = 10 * 1024 * 1024;

function audioMime(file: File) {
  const extension = file.name.split('.').pop()?.toLowerCase();
  if (extension === 'mp3') return 'audio/mpeg';
  if (extension === 'm4a') return 'audio/mp4';
  if (extension === 'wav') return 'audio/wav';
  if (extension === 'ogg') return 'audio/ogg';
  if (extension === 'aac') return 'audio/aac';
  if (extension === 'mp4') return 'video/mp4';
  return '';
}

export function audioTitle(filename: string) {
  return filename.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function uploadAudio(source: File) {
  const mime = audioMime(source);
  if (!mime) throw new Error('Gunakan berkas MP3, M4A, WAV, OGG, AAC, atau MP4.');
  if (!source.size || source.size > MAX_AUDIO_BYTES) throw new Error('Ukuran musik maksimal 10 MB per lagu.');

  const ticket = await api.createAudioUpload({ name: source.name, mime, size: source.size });
  const file = source.type === mime ? source : new File([source], source.name, { type: mime });
  const body = new FormData();
  body.append('cacheControl', '31536000');
  body.append('', file);
  const response = await fetch(ticket.signedUrl, {
    method: 'PUT',
    headers: { 'x-upsert': 'false' },
    body
  });
  if (!response.ok) throw new Error('Upload musik gagal. Pastikan bucket audio sudah diperbarui lalu coba lagi.');
  return { url: ticket.url, title: audioTitle(source.name) };
}
