import { describe, it, expect } from 'vitest';
import { buildEventShareText, buildWhatsAppShareUrl } from '@/lib/share';

describe('share helpers', () => {
  const sampleEvent = {
    title: 'Tech Girls 2027',
    date: '2027-02-15',
    startTime: '10:00',
    venue: 'Main Auditorium, Block A',
    slug: 'tech-girls-2027',
  };

  it('builds a concise event share message with date, time, venue, and prompt', () => {
    const text = buildEventShareText(sampleEvent);
    expect(text).toContain('Tech Girls 2027');
    expect(text).toContain('Mon, Feb 15, 2027 · 10:00 AM');
    expect(text).toContain('Main Auditorium, Block A');
    expect(text).toContain('Register here for your QR ticket:');
  });

  it('omits empty venue/date lines cleanly', () => {
    const text = buildEventShareText({
      title: '   ',
      date: '',
      startTime: '',
      venue: '  ',
      slug: 'dept-event',
    });
    expect(text).toBe('Department Event\n\nRegister here for your QR ticket:');
  });

  it('encodes the message and registration URL into a WhatsApp share link', () => {
    const url = 'https://events.example.edu/e/tech-girls-2027';
    const waUrl = buildWhatsAppShareUrl(sampleEvent, url);
    expect(waUrl.startsWith('https://wa.me/?text=')).toBe(true);
    const decoded = decodeURIComponent(waUrl.slice('https://wa.me/?text='.length));
    expect(decoded).toContain('Tech Girls 2027');
    expect(decoded.endsWith(`\n${url}`)).toBe(true);
  });
});
