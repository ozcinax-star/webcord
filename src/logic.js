const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export function generateRoomCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]).join('');
}

export function normalizeRoomCode(input) {
  const code = String(input ?? '').toUpperCase().replace(/[\s-]/g, '');
  return /^[A-Z0-9]{6}$/.test(code) ? code : null;
}

export function validateNick(input) {
  const nick = String(input ?? '').trim();
  return nick.length >= 1 && nick.length <= 20 ? nick : null;
}

export function uniqueNicks(entries) {
  const seen = new Map();
  const out = new Map();
  for (const { id, nick } of entries) {
    const n = (seen.get(nick) ?? 0) + 1;
    seen.set(nick, n);
    out.set(id, n === 1 ? nick : `${nick} (${n})`);
  }
  return out;
}

// Screen share in a mesh is encoded once per viewer, so the sharer's upload is split between them.
// 4 Mbit/s total fits a typical home upload; each viewer gets 0.3-2.5 Mbit/s.
export const SCREEN_UPLOAD_BUDGET = 4_000_000;
export function screenBitrate(viewers, budget = SCREEN_UPLOAD_BUDGET) {
  const n = Math.max(1, Math.floor(Number(viewers) || 0));
  return Math.round(Math.min(2_500_000, Math.max(300_000, budget / n)));
}

export function cleanMessage(input) {
  const text = String(input ?? '').trim();
  return text ? text.slice(0, 300) : null;
}
