import { describe, it, expect } from 'vitest';
import {
  buildEventOgDescription,
  getSafeOgFlyerDataUrl,
  isValidEventSlugParam,
  truncateText,
} from '@/lib/og';

describe('og helpers', () => {
  it('validates event slug params strictly', () => {
    expect(isValidEventSlugParam('tech-girls-2027')).toBe(true);
    expect(isValidEventSlugParam('a')).toBe(true);
    expect(isValidEventSlugParam('')).toBe(false);
    expect(isValidEventSlugParam('../secret')).toBe(false);
    expect(isValidEventSlugParam('event.png')).toBe(false);
    expect(isValidEventSlugParam('a'.repeat(121))).toBe(false);
  });

  it('truncates long text cleanly with an ellipsis', () => {
    expect(truncateText('  Hello   world  ', 20)).toBe('Hello world');
    expect(truncateText('Annual Department Technology Conference 2027', 20)).toBe(
      'Annual Department T…'
    );
  });

  it('allows only base64 JPEG/PNG flyer data URLs under the size cap', () => {
    const jpeg = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    expect(getSafeOgFlyerDataUrl(jpeg)).toBe(jpeg);
    expect(getSafeOgFlyerDataUrl(png)).toBe(png);
    expect(getSafeOgFlyerDataUrl('data:image/svg+xml;base64,PHN2Zz4=')).toBeNull();
    expect(getSafeOgFlyerDataUrl('https://evil.example/tracker.png')).toBeNull();
    expect(getSafeOgFlyerDataUrl('data:image/webp;base64,UklGRg==')).toBeNull();
    expect(getSafeOgFlyerDataUrl(`data:image/jpeg;base64,${'A'.repeat(1_200_001)}`)).toBeNull();
  });

  it('formats concise event OpenGraph descriptions', () => {
    const desc = buildEventOgDescription({
      date: '2027-02-15',
      startTime: '10:00',
      venue: 'Main Auditorium, Block A',
      department: 'Computer Science',
    });
    expect(desc).toContain('Mon, Feb 15, 2027 · 10:00 AM · Main Auditorium, Block A');
    expect(desc).toContain('Hosted by Computer Science.');
    expect(desc.length).toBeLessThanOrEqual(160);

    const fallback = buildEventOgDescription({
      date: '',
      startTime: '',
      venue: '',
      description: 'An exciting welcome session for all freshmen.',
    });
    expect(fallback).toBe('An exciting welcome session for all freshmen.');
  });
});
