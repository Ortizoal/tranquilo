import { describe, it, expect } from 'vitest';
import {
  BLAST_TEMPLATES,
  buildBlastEmailHtml,
  sanitizeEmailHeader,
  selectBlastRecipients,
} from '@/lib/blast';

describe('sanitizeEmailHeader', () => {
  it('strips CRLF and control characters to prevent header injection', () => {
    expect(sanitizeEmailHeader('  Hello\r\nBcc: attacker@evil.com\tNow  ')).toBe(
      'Hello Bcc: attacker@evil.com Now'
    );
  });
});

describe('selectBlastRecipients', () => {
  const sample = [
    {
      attendeeEmail: 'Ama@Example.edu',
      attendeeName: 'Ama Mensah',
      checkedIn: true,
      ticketCode: 'TRQ-1111-AAAA',
    },
    {
      attendeeEmail: 'ama@example.edu',
      attendeeName: 'Ama Duplicate',
      checkedIn: false,
      ticketCode: 'TRQ-2222-BBBB',
    },
    {
      attendeeEmail: 'kojo@example.edu',
      attendeeName: '  ',
      checkedIn: false,
      ticketCode: 'TRQ-3333-CCCC',
    },
    {
      attendeeEmail: 'not-an-email',
      attendeeName: 'Invalid User',
      checkedIn: false,
    },
  ];

  it('deduplicates emails, skips invalid addresses, and defaults blank names', () => {
    const all = selectBlastRecipients(sample, 'all');
    expect(all).toEqual([
      { email: 'ama@example.edu', name: 'Ama Mensah', ticketCode: 'TRQ-1111-AAAA' },
      { email: 'kojo@example.edu', name: 'Attendee', ticketCode: 'TRQ-3333-CCCC' },
    ]);
  });

  it('filters by not_checked_in and checked_in audiences', () => {
    expect(selectBlastRecipients(sample, 'checked_in').map((r) => r.email)).toEqual([
      'ama@example.edu',
    ]);
    expect(selectBlastRecipients(sample, 'not_checked_in').map((r) => r.email)).toEqual([
      'ama@example.edu',
      'kojo@example.edu',
    ]);
  });
});

describe('buildBlastEmailHtml', () => {
  it('escapes HTML, preserves line breaks, and toggles test banner safely', () => {
    const html = buildBlastEmailHtml({
      recipientName: 'Kwame <Admin>',
      eventTitle: 'Tech & Design',
      eventDate: 'Feb 15, 2027',
      eventStartTime: '10:00 AM',
      eventVenue: 'Block A',
      senderName: 'Dept Exec',
      senderEmail: 'exec@example.edu',
      message: 'Line 1\n<script>alert(1)</script>',
      appUrl: 'https://events.example.edu',
      eventUrl: 'https://events.example.edu/e/tech',
      ticketsUrl: 'https://events.example.edu/tickets',
      ticketCode: 'TRQ-TEST-0000',
      isTest: true,
    });

    expect(html).toContain('Test preview:');
    expect(html).toContain('Kwame &lt;Admin&gt;');
    expect(html).toContain('Tech &amp; Design');
    expect(html).toContain('Line 1<br />&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>');
    expect(html).toContain('TRQ-TEST-0000');
    expect(html).toContain('https://events.example.edu/tickets');

    const realHtml = buildBlastEmailHtml({
      recipientName: 'Ama',
      eventTitle: 'Tech',
      eventDate: 'Feb 15, 2027',
      eventStartTime: '10:00 AM',
      eventVenue: 'Block A',
      senderName: 'Dept Exec',
      message: 'See you soon',
      isTest: false,
    });
    expect(realHtml).not.toContain('Test preview:');
    expect(realHtml).toContain('Block A');

    const thanksTemplate = BLAST_TEMPLATES.find((t) => t.id === 'thanks');
    expect(thanksTemplate?.includeEventDetails).toBe(false);

    const thanksHtml = buildBlastEmailHtml({
      recipientName: 'Ama',
      eventTitle: 'Tech',
      eventDate: 'Feb 15, 2027',
      eventStartTime: '10:00 AM',
      eventVenue: 'Block A',
      senderName: 'Dept Exec',
      message: 'Thank you for coming!',
      eventUrl: 'https://events.example.edu/e/tech',
      ticketsUrl: 'https://events.example.edu/tickets',
      ticketCode: 'TRQ-9999-ZZZZ',
      includeEventDetails: false,
    });
    expect(thanksHtml).toContain('Thank you for coming!');
    expect(thanksHtml).not.toContain('Feb 15, 2027');
    expect(thanksHtml).not.toContain('10:00 AM');
    expect(thanksHtml).not.toContain('Block A');
    expect(thanksHtml).not.toContain('TRQ-9999-ZZZZ');
    expect(thanksHtml).not.toContain('My QR Ticket');
    expect(thanksHtml).not.toContain('View Event Details');
  });
});
