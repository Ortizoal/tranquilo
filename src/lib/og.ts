import { formatEventDate, formatTime } from './utils';

const SAFE_FLYER_DATA_URL_RE = /^data:image\/(?:jpeg|jpg|png);base64,[A-Za-z0-9+/=]+$/;
const MAX_FLYER_DATA_URL_LENGTH = 1_200_000;
const VALID_SLUG_RE = /^[a-z0-9-]+$/i;

export function isValidEventSlugParam(slug: string): boolean {
  return slug.length >= 1 && slug.length <= 120 && VALID_SLUG_RE.test(slug);
}

export function truncateText(text: string, maxLength: number): string {
  const cleaned = text.replace(/\s+/g, ' ').trim();
  if (cleaned.length <= maxLength) return cleaned;
  return `${cleaned.slice(0, Math.max(1, maxLength - 1)).trimEnd()}…`;
}

export function getSafeOgFlyerDataUrl(flyerUrl?: string): string | null {
  const trimmed = (flyerUrl || '').trim();
  if (!trimmed || trimmed.length > MAX_FLYER_DATA_URL_LENGTH) return null;
  if (!SAFE_FLYER_DATA_URL_RE.test(trimmed)) return null;
  return trimmed;
}

export function buildEventOgDescription(event: {
  date: string;
  startTime: string;
  venue: string;
  department?: string;
  description?: string;
}): string {
  const metaParts = [
    formatEventDate(event.date),
    formatTime(event.startTime),
    event.venue.trim(),
  ].filter(Boolean);

  const prefix = metaParts.join(' · ');
  const tail = event.department?.trim()
    ? `Hosted by ${event.department.trim()}. Register free for your QR code ticket.`
    : 'Register free to get your scannable QR code ticket.';

  if (!prefix) {
    return truncateText(event.description?.trim() || tail, 160);
  }
  return truncateText(`${prefix} — ${tail}`, 160);
}
