import { formatEventDate, formatTime } from './utils';

export interface ShareableEventInfo {
  title: string;
  date: string;
  startTime: string;
  venue: string;
  slug: string;
}

export function buildEventShareText(event: ShareableEventInfo): string {
  const lines = [event.title.trim() || 'Department Event'];
  const whenParts = [formatEventDate(event.date), formatTime(event.startTime)].filter(Boolean);
  if (whenParts.length > 0) {
    lines.push(whenParts.join(' · '));
  }
  if (event.venue?.trim()) {
    lines.push(event.venue.trim());
  }
  lines.push('', 'Register here for your QR ticket:');
  return lines.join('\n');
}

export function buildWhatsAppShareUrl(event: ShareableEventInfo, url: string): string {
  const text = `${buildEventShareText(event)}\n${url}`;
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}
