import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  buildGoogleCalendarUrl,
  buildIcsContent,
  downloadIcsFile,
} from '@/lib/calendar';

describe('buildGoogleCalendarUrl', () => {
  it('builds a valid Google Calendar template URL with explicit endTime', () => {
    const url = buildGoogleCalendarUrl({
      title: 'Tech Girls Conference 2027',
      date: '2027-03-12',
      startTime: '09:00',
      endTime: '15:00',
      venue: 'ATU Main Auditorium, Accra',
      description: 'Ticket Code: TRQ-8K4M-2P9X',
      url: 'https://tranquilo.example/e/tech-girls',
    });

    expect(url).not.toBeNull();
    const parsed = new URL(url!);
    expect(parsed.origin + parsed.pathname).toBe('https://calendar.google.com/calendar/render');
    expect(parsed.searchParams.get('action')).toBe('TEMPLATE');
    expect(parsed.searchParams.get('text')).toBe('Tech Girls Conference 2027');
    expect(parsed.searchParams.get('dates')).toBe('20270312T090000/20270312T150000');
    expect(parsed.searchParams.get('location')).toBe('ATU Main Auditorium, Accra');
    expect(parsed.searchParams.get('details')).toBe(
      'Ticket Code: TRQ-8K4M-2P9X\n\nhttps://tranquilo.example/e/tech-girls'
    );
  });

  it('defaults to 2 hours when endTime is missing and rolls overnight across month boundaries', () => {
    const defaultDur = buildGoogleCalendarUrl({
      title: 'Evening Meetup',
      date: '2027-01-31',
      startTime: '23:00',
    });
    expect(new URL(defaultDur!).searchParams.get('dates')).toBe(
      '20270131T230000/20270201T010000'
    );

    const overnight = buildGoogleCalendarUrl({
      title: 'Hackathon Lock-In',
      date: '2027-02-28',
      startTime: '20:00',
      endTime: '06:00',
    });
    expect(new URL(overnight!).searchParams.get('dates')).toBe(
      '20270228T200000/20270301T060000'
    );
  });

  it('returns null for invalid dates or times', () => {
    expect(
      buildGoogleCalendarUrl({ title: 'Bad', date: '2027-02-30', startTime: '09:00' })
    ).toBeNull();
    expect(
      buildGoogleCalendarUrl({ title: 'Bad', date: 'not-a-date', startTime: '09:00' })
    ).toBeNull();
    expect(
      buildGoogleCalendarUrl({ title: 'Bad', date: '2027-03-12', startTime: '25:00' })
    ).toBeNull();
  });
});

describe('buildIcsContent', () => {
  it('outputs CRLF-delimited RFC 5545 content with escaped special characters', () => {
    const ics = buildIcsContent({
      title: 'AI, Web; & Agents\\Lab',
      date: '2027-03-12',
      startTime: '14:00',
      endTime: '16:30',
      venue: 'Room 204, Block A',
      description: 'Line 1\nLine 2; bring laptop',
      uid: 'TRQ-1234-5678',
    });

    expect(ics).not.toBeNull();
    expect(ics!.endsWith('\r\n')).toBe(true);
    expect(ics).toContain('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n');
    expect(ics).toContain('UID:TRQ-1234-5678@tranquilo.events\r\n');
    expect(ics).toContain('DTSTART:20270312T140000\r\n');
    expect(ics).toContain('DTEND:20270312T163000\r\n');
    expect(ics).toContain('SUMMARY:AI\\, Web\\; & Agents\\\\Lab\r\n');
    expect(ics).toContain('LOCATION:Room 204\\, Block A\r\n');
    expect(ics).toContain('DESCRIPTION:Line 1\\nLine 2\\; bring laptop\r\n');
    expect(ics).toContain('END:VCALENDAR\r\n');
  });
});

describe('downloadIcsFile', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('creates a text/calendar blob, triggers download, and revokes the object URL', async () => {
    const clickSpy = vi.fn();
    const anchor = { href: '', download: '', click: clickSpy };

    const createObjectURL = vi.fn(() => 'blob:ics-mock');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', { createElement: vi.fn(() => anchor) });

    const ok = downloadIcsFile({
      title: 'Tech Girls 2027',
      date: '2027-03-12',
      startTime: '09:00',
    });

    expect(ok).toBe(true);
    expect(anchor.download).toBe('tech-girls-2027.ics');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:ics-mock');
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const blob = (createObjectURL.mock.calls[0] as unknown as [Blob])[0];
    expect(blob.type).toBe('text/calendar;charset=utf-8');
    expect(await blob.text()).toContain('BEGIN:VCALENDAR');
  });
});
