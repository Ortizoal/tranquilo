import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { escapeHtml, getAppUrl } from '@/lib/mailer';
import {
  isSameOriginRequest,
  getClientIp,
  checkRateLimit,
  checkDailyEmailQuota,
  reserveDailyEmailQuota,
} from '@/lib/api-security';

describe('escapeHtml', () => {
  it('escapes HTML special characters to prevent injection', () => {
    expect(escapeHtml(`<script>alert("xss" & '1')</script>`)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot; &amp; &#039;1&#039;)&lt;/script&gt;'
    );
  });
});

describe('getAppUrl', () => {
  const originalEnv = process.env.NEXT_PUBLIC_APP_URL;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete process.env.NEXT_PUBLIC_APP_URL;
    } else {
      process.env.NEXT_PUBLIC_APP_URL = originalEnv;
    }
  });

  it('normalizes valid http/https URLs to origin and rejects invalid schemes', () => {
    process.env.NEXT_PUBLIC_APP_URL = 'https://events.example.edu/some/path/';
    expect(getAppUrl()).toBe('https://events.example.edu');

    process.env.NEXT_PUBLIC_APP_URL = 'javascript:alert(1)';
    expect(getAppUrl()).toBe('');

    process.env.NEXT_PUBLIC_APP_URL = 'not-a-url';
    expect(getAppUrl()).toBe('');

    delete process.env.NEXT_PUBLIC_APP_URL;
    expect(getAppUrl()).toBe('');
  });
});

describe('isSameOriginRequest', () => {
  const originalAppUrl = process.env.NEXT_PUBLIC_APP_URL;
  const originalNodeEnv = process.env.NODE_ENV;

  afterEach(() => {
    if (originalAppUrl === undefined) delete process.env.NEXT_PUBLIC_APP_URL;
    else process.env.NEXT_PUBLIC_APP_URL = originalAppUrl;
    vi.stubEnv('NODE_ENV', originalNodeEnv ?? 'test');
  });

  it('accepts matching Origin or Referer against host or x-forwarded-host', () => {
    const req = new Request('https://tranquilo.example/api/send-ticket', {
      headers: {
        origin: 'https://tranquilo.example',
        host: 'tranquilo.example',
      },
    });
    expect(isSameOriginRequest(req)).toBe(true);

    const forwardedReq = new Request('http://internal/api/send-ticket', {
      headers: {
        referer: 'https://app.example.edu/e/my-event',
        'x-forwarded-host': 'app.example.edu, proxy.internal',
      },
    });
    expect(isSameOriginRequest(forwardedReq)).toBe(true);
  });

  it('rejects cross-origin requests and malformed origin headers', () => {
    const crossOrigin = new Request('https://tranquilo.example/api/send-ticket', {
      headers: {
        origin: 'https://evil.example',
        host: 'tranquilo.example',
      },
    });
    expect(isSameOriginRequest(crossOrigin)).toBe(false);

    const malformed = new Request('https://tranquilo.example/api/send-ticket', {
      headers: {
        origin: 'not a url',
        host: 'tranquilo.example',
      },
    });
    expect(isSameOriginRequest(malformed)).toBe(false);
  });

  it('rejects missing Origin/Referer in production but allows it in non-production', () => {
    const bareReq = new Request('https://tranquilo.example/api/send-ticket', {
      headers: { host: 'tranquilo.example' },
    });

    vi.stubEnv('NODE_ENV', 'test');
    expect(isSameOriginRequest(bareReq)).toBe(true);

    vi.stubEnv('NODE_ENV', 'production');
    expect(isSameOriginRequest(bareReq)).toBe(false);
  });
});

describe('getClientIp', () => {
  it('prefers first IP from x-forwarded-for, then x-real-ip, then unknown', () => {
    expect(
      getClientIp(
        new Request('https://example.com', {
          headers: { 'x-forwarded-for': '203.0.113.10, 10.0.0.1' },
        })
      )
    ).toBe('203.0.113.10');

    expect(
      getClientIp(
        new Request('https://example.com', {
          headers: { 'x-real-ip': '198.51.100.7' },
        })
      )
    ).toBe('198.51.100.7');

    expect(getClientIp(new Request('https://example.com'))).toBe('unknown');
  });
});

describe('checkRateLimit & checkDailyEmailQuota', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2027-01-02T12:00:00.000Z'));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('allows up to limit within window, blocks overflow with retryAfterSec, then resets after window', () => {
    const key = `test-limit-${Math.random()}`;
    expect(checkRateLimit(key, 2, 10_000)).toEqual({ allowed: true, retryAfterSec: 0 });

    vi.advanceTimersByTime(3_000);
    expect(checkRateLimit(key, 2, 10_000)).toEqual({ allowed: true, retryAfterSec: 0 });

    const blocked = checkRateLimit(key, 2, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSec).toBe(7);

    vi.advanceTimersByTime(7_001);
    expect(checkRateLimit(key, 2, 10_000)).toEqual({ allowed: true, retryAfterSec: 0 });
  });

  it('enforces daily email soft quota', () => {
    expect(checkDailyEmailQuota(1).allowed).toBe(true);
    expect(checkDailyEmailQuota(1).allowed).toBe(false);
  });

  it('reserves multi-recipient email quotas atomically without partial deduction', () => {
    // Advance past the 24h window so previous test bucket entry expires
    vi.advanceTimersByTime(24 * 60 * 60 * 1000 + 1_000);
    expect(reserveDailyEmailQuota(4, 5)).toEqual({
      allowed: true,
      remaining: 1,
      retryAfterSec: 0,
    });
    const blocked = reserveDailyEmailQuota(2, 5);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(1);
    expect(reserveDailyEmailQuota(1, 5)).toEqual({
      allowed: true,
      remaining: 0,
      retryAfterSec: 0,
    });
  });
});
