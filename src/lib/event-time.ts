export type EventTimingState = 'upcoming' | 'today' | 'live' | 'ended';

export interface EventTimingBadge {
  state: EventTimingState;
  label: string;
}

export interface VenueLink {
  href: string;
  label: string;
}

function parseLocalDateTime(dateStr: string, timeStr?: string): Date | null {
  const dateParts = (dateStr || '').split('-').map(Number);
  if (dateParts.length !== 3) return null;
  const [year, month, day] = dateParts;
  if (!year || !month || !day) return null;

  let hour = 0;
  let minute = 0;
  if (timeStr) {
    const timeParts = timeStr.split(':').map(Number);
    if (timeParts.length >= 2 && !Number.isNaN(timeParts[0]) && !Number.isNaN(timeParts[1])) {
      hour = timeParts[0];
      minute = timeParts[1];
    }
  }

  const parsed = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getFullYear() !== year ||
    parsed.getMonth() !== month - 1 ||
    parsed.getDate() !== day
  ) {
    return null;
  }
  return parsed;
}

export function getEventTimingBadge(
  event: { date: string; startTime: string; endTime?: string },
  now: Date = new Date()
): EventTimingBadge | null {
  const start = parseLocalDateTime(event.date, event.startTime);
  if (!start) return null;

  let end = event.endTime ? parseLocalDateTime(event.date, event.endTime) : null;
  if (!end) {
    // Default to 2 hours when no end time is specified
    end = new Date(start.getTime() + 2 * 60 * 60 * 1000);
  } else if (end.getTime() <= start.getTime()) {
    // Handle overnight events ending after midnight
    end = new Date(end.getTime() + 24 * 60 * 60 * 1000);
  }

  const nowMs = now.getTime();
  if (nowMs >= end.getTime()) {
    return { state: 'ended', label: 'Event ended' };
  }

  if (nowMs >= start.getTime()) {
    return { state: 'live', label: 'Happening now' };
  }

  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEventDay = new Date(start.getFullYear(), start.getMonth(), start.getDate()).getTime();
  const diffDays = Math.round((startOfEventDay - startOfToday) / (24 * 60 * 60 * 1000));

  if (diffDays <= 0) {
    const diffMins = Math.ceil((start.getTime() - nowMs) / (60 * 1000));
    if (diffMins < 60) {
      const mins = Math.max(1, diffMins);
      return { state: 'today', label: `Starts in ${mins} min` };
    }
    const diffHours = Math.round(diffMins / 60);
    if (diffHours <= 6) {
      return {
        state: 'today',
        label: `Starts in ${diffHours} ${diffHours === 1 ? 'hr' : 'hrs'}`,
      };
    }
    return { state: 'today', label: 'Starts today' };
  }

  if (diffDays === 1) {
    return { state: 'upcoming', label: 'Starts tomorrow' };
  }

  return { state: 'upcoming', label: `Starts in ${diffDays} days` };
}

export function buildVenueLink(venue: string): VenueLink | null {
  const trimmed = (venue || '').trim();
  if (!trimmed) return null;

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return { href: parsed.href, label: 'Open location link' };
      }
    } catch {
      return null;
    }
  }

  return {
    href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(trimmed)}`,
    label: 'Open in Google Maps',
  };
}
