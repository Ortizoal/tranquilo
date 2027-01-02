import crypto from 'node:crypto';
import { describe, it, expect, afterEach } from 'vitest';
import {
  getCloudinaryConfig,
  isValidImageMagicBytes,
  optimizeCloudinaryUrl,
  signCloudinaryParams,
} from '@/lib/cloudinary';

describe('getCloudinaryConfig', () => {
  const keys = [
    'CLOUDINARY_CLOUD_NAME',
    'CLOUDINARY_API_KEY',
    'CLOUDINARY_API_SECRET',
    'CLOUDINARY_FOLDER',
  ] as const;
  const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));

  afterEach(() => {
    for (const k of keys) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('returns null when any required credential is missing', () => {
    process.env.CLOUDINARY_CLOUD_NAME = 'demo-cloud';
    process.env.CLOUDINARY_API_KEY = '12345';
    delete process.env.CLOUDINARY_API_SECRET;
    expect(getCloudinaryConfig()).toBeNull();
  });

  it('returns trimmed config with default folder and sanitizes unsafe folder names', () => {
    process.env.CLOUDINARY_CLOUD_NAME = ' demo-cloud ';
    process.env.CLOUDINARY_API_KEY = ' 12345 ';
    process.env.CLOUDINARY_API_SECRET = ' secret ';
    delete process.env.CLOUDINARY_FOLDER;
    expect(getCloudinaryConfig()).toEqual({
      cloudName: 'demo-cloud',
      apiKey: '12345',
      apiSecret: 'secret',
      folder: 'tranquilo/flyers',
    });

    process.env.CLOUDINARY_FOLDER = 'bad folder!../x';
    expect(getCloudinaryConfig()?.folder).toBe('tranquilo/flyers');

    process.env.CLOUDINARY_FOLDER = '/dept/events/';
    expect(getCloudinaryConfig()?.folder).toBe('dept/events');
  });
});

describe('isValidImageMagicBytes', () => {
  it('accepts valid PNG, JPEG, and WebP signatures', () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]);
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x10, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(isValidImageMagicBytes(png, 'image/png')).toBe(true);
    expect(isValidImageMagicBytes(jpg, 'image/jpeg')).toBe(true);
    expect(isValidImageMagicBytes(webp, 'image/webp')).toBe(true);
  });

  it('rejects mismatched MIME types, SVG payloads, and truncated buffers', () => {
    const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);

    expect(isValidImageMagicBytes(svg, 'image/png')).toBe(false);
    expect(isValidImageMagicBytes(svg, 'image/svg+xml')).toBe(false);
    expect(isValidImageMagicBytes(jpg, 'image/png')).toBe(false);
    expect(isValidImageMagicBytes(new Uint8Array([0xff, 0xd8, 0xff]), 'image/jpeg')).toBe(false);
  });
});

describe('signCloudinaryParams', () => {
  it('sorts parameters alphabetically, skips empty values, and computes SHA-1 signature', () => {
    const sig = signCloudinaryParams(
      { timestamp: 1700000000, folder: 'tranquilo/flyers', empty: '' },
      'my_api_secret'
    );
    const expected = crypto
      .createHash('sha1')
      .update('folder=tranquilo/flyers&timestamp=1700000000my_api_secret')
      .digest('hex');
    expect(sig).toBe(expected);
  });
});

describe('optimizeCloudinaryUrl', () => {
  it('inserts auto optimization transform once and rejects non-Cloudinary hosts', () => {
    const raw = 'https://res.cloudinary.com/demo/image/upload/v123/tranquilo/flyers/sample.jpg';
    const expected =
      'https://res.cloudinary.com/demo/image/upload/f_auto,q_auto,w_1200,c_limit/v123/tranquilo/flyers/sample.jpg';

    expect(optimizeCloudinaryUrl(raw)).toBe(expected);
    expect(optimizeCloudinaryUrl(expected)).toBe(expected);
    expect(optimizeCloudinaryUrl('https://evil.example/image/upload/a.jpg')).toBe('');
    expect(optimizeCloudinaryUrl('http://res.cloudinary.com/demo/image/upload/a.jpg')).toBe('');
  });
});
