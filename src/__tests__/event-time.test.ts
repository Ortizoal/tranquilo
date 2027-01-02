import { describe, it, expect } from 'vitest';
import { buildVenueLink, getEventTimingBadge } from '@/lib/event-time';

describe('getEventTimingBadge', () => {
  const baseEvent = { date: '2027-02-15', startTime: '10:00', endTime: '12:00' };

  it('shows days away and tomorrow using calendar days', () => {
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 3, 14, 0))).toEqual({
      state: 'upcoming',
      label: 'Starts in 12 days',
    });
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 14, 22, 0))).toEqual({
      state: 'upcoming',
      label: 'Starts tomorrow',
    });
  });

  it('shows today, hours away, and minutes away on event day', () => {
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 15, 0, 30))).toEqual({
      state: 'today',
      label: 'Starts today',
    });
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 15, 7, 0))).toEqual({
      state: 'today',
      label: 'Starts in 3 hrs',
    });
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 15, 9, 15))).toEqual({
      state: 'today',
      label: 'Starts in 45 min',
    });
  });

  it('detects live and ended states and supports overnight end times', () => {
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 15, 10, 30))).toEqual({
      state: 'live',
      label: 'Happening now',
    });
    expect(getEventTimingBadge(baseEvent, new Date(2027, 1, 15, 12, 0))).toEqual({
      state: 'ended',
      label: 'Event ended',
    });

    const overnight = { date: '2027-02-15', startTime: '22:00', endTime: '02:00' };
    expect(getEventTimingBadge(overnight, new Date(2027, 1, 16, 1, 0))).toEqual({
      state: 'live',
      label: 'Happening now',
    });
    expect(getEventTimingBadge(overnight, new Date(2027, 1, 16, 2, 1))).toEqual({
      state: 'ended',
      label: 'Event ended',
    });
  });

  it('defaults duration to 2 hours when endTime is missing and returns null for invalid dates', () => {
    expect(
      getEventTimingBadge({ date: '2027-02-15', startTime: '10:00' }, new Date(2027, 1, 15, 11, 59))
    ).toEqual({
      state: 'live',
      label: 'Happening now',
    });
    expect(
      getEventTimingBadge({ date: '2027-02-15', startTime: '10:00' }, new Date(2027, 1, 15, 12, 0))
    ).toEqual({
      state: 'ended',
      label: 'Event ended',
    });
    expect(getEventTimingBadge({ date: '2027-02-31', startTime: '10:00' })).toBeNull();
  });
});

describe('buildVenueLink', () => {
  it('builds a Google Maps search URL for physical venue names', () => {
    const link = buildVenueLink('Main Auditorium, Block A');
    expect(link).toEqual({
      href: 'https://www.google.com/maps/search/?api=1&query=Main%20Auditorium%2C%20Block%20A',
      label: 'Open in Google Maps',
    });
  });

  it('uses direct http/https links when venue is a URL and ignores empty or unsafe input', () => {
    expect(buildVenueLink('https://meet.google.com/abc-defg-hij')).toEqual({
      href: 'https://meet.google.com/abc-defg-hij',
      label: 'Open location link',
    });
    expect(buildVenueLink('   ')).toBeNull();
    // Non-http(s) strings are treated as text search queries, never executed as schemes
    expect(buildVenueLink('javascript:alert(1)')?.href.startsWith('https://www.google.com/maps/')).toBe(
      true
    );
  });
});
