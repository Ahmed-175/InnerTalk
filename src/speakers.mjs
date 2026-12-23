/**
 * Speaker identity helpers: the two primary voices (Me / Myself) plus up to
 * three custom speakers configured in the editor. A message's speaker is
 * resolved from `speaker_id` first, then the legacy `sender` column, so
 * messages written before custom speakers existed keep their voice.
 */
export const MAX_SPEAKERS = 5;
export const SPEAKER_PALETTE = ['#66704c', '#97744a', '#7ba0c4', '#b4658a', '#4f7a7d'];

export const FALLBACK_SPEAKERS = [
  { id: 'me', name: 'Me', name_ar: 'أنا', color: '#66704c', is_primary: 1, isPrimary: true, sort_order: 0 },
  { id: 'myself', name: 'Myself', name_ar: 'ذاتي', color: '#97744a', is_primary: 1, isPrimary: true, sort_order: 1 },
];

/** The speaker list to show: bootstrap speakers, or the primaries as a guard. */
export function speakerList(speakers) {
  return Array.isArray(speakers) && speakers.length ? speakers : FALLBACK_SPEAKERS;
}

export function speakerDisplayName(speaker, en) {
  if (!speaker) return en ? 'Me' : 'أنا';
  return en ? speaker.name : speaker.name_ar || speaker.name;
}

/** Resolve the speaker who "speaks" a message (name + color follow it). */
export function speakerForMessage(message, speakers) {
  const list = speakerList(speakers);
  const key = message?.speaker_id || message?.speakerId || message?.sender || 'me';
  return list.find(s => s.id === key) || list.find(s => s.id === (message?.sender || 'me')) || list[0];
}

export function isPrimarySpeaker(speaker) {
  return !!speaker && (!!speaker.isPrimary || !!speaker.is_primary || speaker.id === 'me' || speaker.id === 'myself');
}

/** Soft background tint for a speaker color ("#rrggbb" + alpha), hex-safe. */
export function speakerTint(color, alpha = '24') {
  return /^#[0-9a-f]{6}$/i.test(String(color || '')) ? `${color}${alpha}` : color;
}

/** Suggested default color for the next custom speaker. */
export function nextSpeakerColor(speakers) {
  return SPEAKER_PALETTE[speakerList(speakers).length % SPEAKER_PALETTE.length];
}

export default { MAX_SPEAKERS, SPEAKER_PALETTE, FALLBACK_SPEAKERS, speakerList, speakerDisplayName, speakerForMessage, isPrimarySpeaker, speakerTint, nextSpeakerColor };
