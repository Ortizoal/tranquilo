export interface CalendarEventInput {
  title: string;
  date: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string; // HH:mm (defaults to startTime + 2h when omitted)
  venue?: string;
  description?: string;
  url?: string;
  uid?: string;
}

interface ParsedRange {
  startCompact: string; // YYYYMMDDTHHmmss
  endCompact: string; // YYYYMMDDTHHmmss
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function formatCompactDate(utcDate: Date, hours: number, minutes: number): string {
  const y = utcDate.getUTCFullYear();
  const m = pad2(utcDate.getUTCMonth() + 1);
  const d = pad2(utcDate.getUTCDate());
  return `${y}${m}${d}T${pad2(hours)}${pad2(minutes)}00`;
}

function parseTime(value: string | undefined): { hours: number; minutes: number } | null {
  if (!value) return null;
  const match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours < 0 || hours > 23 || minutes < 0 || minutes > 59) return null;
  return { hours, minutes };
}

function parseEventRange(event: CalendarEventInput): ParsedRange | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(event.date.trim());
  const start = parseTime(event.startTime);
  if (!dateMatch || !start) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  // Use UTC math purely for calendar arithmetic so no local timezone/DST shift occurs
  const startDate = new Date(Date.UTC(year, month - 1, day));
  if (
    startDate.getUTCFullYear() !== year ||
    startDate.getUTCMonth() !== month - 1 ||
    startDate.getUTCDate() !== day
  ) {
    return null;
  }

  const end = parseTime(event.endTime);
  let endDate = new Date(startDate.getTime());
  let endHours: number;
  let endMinutes: number;

  if (end) {
    endHours = end.hours;
    endMinutes = end.minutes;
    const startTotal = start.hours * 60 + start.minutes;
    const endTotal = endHours * 60 + endMinutes;
    if (endTotal <= startTotal) {
      // Overnight event: roll end date forward by 1 day
      endDate.setUTCDate(endDate.getUTCDate() + 1);
    }
  } else {
    // Default duration: 2 hours
    const endMs =
      Date.UTC(year, month - 1, day, start.hours, start.minutes) + 2 * 60 * 60 * 1000;
    const dt = new Date(endMs);
    endDate = new Date(Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate()));
    endHours = dt.getUTCHours();
    endMinutes = dt.getUTCMinutes();
  }

  return {
    startCompact: formatCompactDate(startDate, start.hours, start.minutes),
    endCompact: formatCompactDate(endDate, endHours, endMinutes),
  };
}

function escapeIcsText(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function sanitizeFilename(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 50) || 'tranquilo-event'
  );
}

export function buildGoogleCalendarUrl(event: CalendarEventInput): string | null {
  const range = parseEventRange(event);
  if (!range) return null;

  const detailsParts = [event.description?.trim(), event.url?.trim()].filter(Boolean);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title.trim(),
    dates: `${range.startCompact}/${range.endCompact}`,
  });
  if (detailsParts.length > 0) {
    params.set('details', detailsParts.join('\n\n'));
  }
  if (event.venue?.trim()) {
    params.set('location', event.venue.trim());
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildIcsContent(event: CalendarEventInput): string | null {
  const range = parseEventRange(event);
  if (!range) return null;

  const now = new Date();
  const dtStamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;
  const safeUid = (event.uid || sanitizeFilename(event.title)).replace(/[^a-zA-Z0-9._-]/g, '-');
  const detailsParts = [event.description?.trim(), event.url?.trim()].filter(Boolean);

  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Tranquilo//Department Events//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${safeUid}@tranquilo.events`,
    `DTSTAMP:${dtStamp}`,
    `DTSTART:${range.startCompact}`,
    `DTEND:${range.endCompact}`,
    `SUMMARY:${escapeIcsText(event.title.trim())}`,
    ...(event.venue?.trim() ? [`LOCATION:${escapeIcsText(event.venue.trim())}`] : []),
    ...(detailsParts.length > 0
      ? [`DESCRIPTION:${escapeIcsText(detailsParts.join('\n\n'))}`]
      : []),
    ...(event.url?.trim() ? [`URL:${event.url.trim()}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ];

  return `${lines.join('\r\n')}\r\n`;
}

export function downloadIcsFile(event: CalendarEventInput, filename?: string): boolean {
  const content = buildIcsContent(event);
  if (!content) return false;

  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename || `${sanitizeFilename(event.title)}.ics`;
  a.click();
  URL.revokeObjectURL(url);
  return true;
}
