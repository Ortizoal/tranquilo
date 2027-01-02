import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  slugify,
  generateTicketCode,
  generateId,
  formatEventDate,
  formatTime,
  exportAttendeesCsv,
  getNextCloneDate,
  COVER_THEMES,
} from '@/lib/utils';

describe('slugify', () => {
  it('lowercases, trims, strips punctuation, and collapses spaces/hyphens', () => {
    expect(slugify('  Tech Girls Conference 2027!  ')).toBe('tech-girls-conference-2027');
    expect(slugify('AI & Web Apps --- Workshop #1')).toBe('ai-web-apps-workshop-1');
  });

  it('truncates slugs to 60 characters without trailing hyphens', () => {
    const longTitle = 'Department '.repeat(12);
    const result = slugify(longTitle);
    expect(result.length).toBeLessThanOrEqual(60);
    expect(result.endsWith('-')).toBe(false);
    expect(slugify('---hello-world---')).toBe('hello-world');
  });

  it('returns empty string for punctuation-only input', () => {
    expect(slugify('!!!@@@')).toBe('');
  });
});

describe('generateTicketCode', () => {
  it('matches TRQ-XXXX-XXXX format with unambiguous 32-char alphabet', () => {
    const pattern = /^TRQ-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
    for (let i = 0; i < 50; i++) {
      expect(generateTicketCode()).toMatch(pattern);
    }
  });

  it('produces unique codes across consecutive generations', () => {
    const codes = new Set(Array.from({ length: 100 }, () => generateTicketCode()));
    expect(codes.size).toBe(100);
  });
});

describe('generateId', () => {
  it('uses the supplied prefix and produces distinct values', () => {
    const a = generateId('evt');
    const b = generateId('evt');
    expect(a.startsWith('evt_')).toBe(true);
    expect(b.startsWith('evt_')).toBe(true);
    expect(a).not.toBe(b);
  });
});

describe('formatEventDate & formatTime', () => {
  it('formats YYYY-MM-DD dates in US short style without timezone shift', () => {
    expect(formatEventDate('2027-03-12')).toBe('Fri, Mar 12, 2027');
    expect(formatEventDate('')).toBe('');
    expect(formatEventDate('invalid')).toBe('invalid');
  });

  it('formats 24-hour times to 12-hour AM/PM', () => {
    expect(formatTime('00:05')).toBe('12:05 AM');
    expect(formatTime('09:30')).toBe('9:30 AM');
    expect(formatTime('12:00')).toBe('12:00 PM');
    expect(formatTime('17:45')).toBe('5:45 PM');
    expect(formatTime('')).toBe('');
  });
});

describe('COVER_THEMES', () => {
  it('contains 6 distinct gradient values', () => {
    expect(COVER_THEMES).toHaveLength(6);
    expect(new Set(COVER_THEMES.map((t) => t.value)).size).toBe(6);
  });
});

describe('exportAttendeesCsv', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds properly quoted CSV with headers and triggers download cleanup', async () => {
    let capturedBlob: Blob | null = null;
    const clickSpy = vi.fn();
    const anchorMock = { href: '', download: '', click: clickSpy };

    const createObjectURL = vi.fn((blob: Blob) => {
      capturedBlob = blob;
      return 'blob:mock-url';
    });
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL });
    vi.stubGlobal('document', {
      createElement: vi.fn(() => anchorMock),
    });

    exportAttendeesCsv('Tech "Girls" 2027', [
      {
        attendeeName: 'Ama "Ace" Mensah',
        attendeeEmail: 'ama@student.edu',
        contact: '024 555 0142',
        program: 'Cybersecurity, Year 2',
        ticketCode: 'TRQ-8K4M-2P9X',
        checkedIn: true,
        checkedInAt: '2027-03-12T09:10:00.000Z',
        checkedInBy: 'vol@student.edu',
        createdAt: '2027-03-01T08:00:00.000Z',
      },
      {
        attendeeName: 'Kwame Boateng',
        attendeeEmail: 'kwame@student.edu',
        ticketCode: 'TRQ-5N7R-4W2Q',
        checkedIn: false,
        checkedInAt: null,
        checkedInBy: null,
        createdAt: '2027-03-02T08:00:00.000Z',
      },
    ]);

    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(anchorMock.download).toBe('tech-girls-2027-attendees.csv');
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock-url');

    expect(capturedBlob).not.toBeNull();
    const csv = await capturedBlob!.text();
    const lines = csv.split('\n');
    expect(lines[0]).toBe(
      'Name,Email,Contact,Class / Program,Ticket Code,Checked In,Checked In At,Checked In By,Registered At'
    );
    expect(lines[1]).toBe(
      '"Ama ""Ace"" Mensah","ama@student.edu","024 555 0142","Cybersecurity, Year 2","TRQ-8K4M-2P9X","Yes","2027-03-12T09:10:00.000Z","vol@student.edu","2027-03-01T08:00:00.000Z"'
    );
    expect(lines[2]).toBe(
      '"Kwame Boateng","kwame@student.edu","","","TRQ-5N7R-4W2Q","No","","","2027-03-02T08:00:00.000Z"'
    );
  });
});

describe('getNextCloneDate', () => {
  it('keeps future dates and bumps today, past, or empty dates to tomorrow', () => {
    const now = new Date(2027, 0, 2, 9, 0); // Jan 2, 2027
    expect(getNextCloneDate('2027-02-15', now)).toBe('2027-02-15');
    expect(getNextCloneDate('2027-01-02', now)).toBe('2027-01-03');
    expect(getNextCloneDate('2026-12-20', now)).toBe('2027-01-03');
    expect(getNextCloneDate('', now)).toBe('2027-01-03');
    expect(getNextCloneDate('invalid', now)).toBe('2027-01-03');
  });
});
