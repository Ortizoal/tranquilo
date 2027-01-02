import crypto from 'node:crypto';

export interface CloudinaryConfig {
  cloudName: string;
  apiKey: string;
  apiSecret: string;
  folder: string;
}

export const ALLOWED_FLYER_MIME_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
]);

// Keep below Vercel's 4.5 MB serverless request body limit
export const MAX_FLYER_BYTES = 4 * 1024 * 1024;

export function getCloudinaryConfig(): CloudinaryConfig | null {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) return null;

  const rawFolder = process.env.CLOUDINARY_FOLDER?.trim() || 'tranquilo/flyers';
  const safeFolder = /^[a-zA-Z0-9/_-]+$/.test(rawFolder)
    ? rawFolder.replace(/^\/+|\/+$/g, '') || 'tranquilo/flyers'
    : 'tranquilo/flyers';

  return { cloudName, apiKey, apiSecret, folder: safeFolder };
}

export function isValidImageMagicBytes(bytes: Uint8Array, mimeType: string): boolean {
  if (bytes.length < 12) return false;

  if (mimeType === 'image/png') {
    return (
      bytes[0] === 0x89 &&
      bytes[1] === 0x50 &&
      bytes[2] === 0x4e &&
      bytes[3] === 0x47 &&
      bytes[4] === 0x0d &&
      bytes[5] === 0x0a &&
      bytes[6] === 0x1a &&
      bytes[7] === 0x0a
    );
  }

  if (mimeType === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }

  if (mimeType === 'image/webp') {
    // RIFF....WEBP
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    );
  }

  return false;
}

export function signCloudinaryParams(
  params: Record<string, string | number>,
  apiSecret: string
): string {
  const stringToSign = Object.keys(params)
    .filter((key) => params[key] !== '' && params[key] !== undefined && params[key] !== null)
    .sort()
    .map((key) => `${key}=${params[key]}`)
    .join('&');

  return crypto
    .createHash('sha1')
    .update(`${stringToSign}${apiSecret}`)
    .digest('hex');
}

export function optimizeCloudinaryUrl(secureUrl: string): string {
  if (!secureUrl.startsWith('https://res.cloudinary.com/')) {
    return '';
  }
  const transform = 'f_auto,q_auto,w_1200,c_limit';
  const marker = '/image/upload/';
  const idx = secureUrl.indexOf(marker);
  if (idx === -1) return secureUrl;

  const afterMarker = secureUrl.slice(idx + marker.length);
  // Avoid inserting duplicate transform if already present
  if (afterMarker.startsWith(`${transform}/`)) {
    return secureUrl;
  }
  const optimized = `${secureUrl.slice(0, idx + marker.length)}${transform}/${afterMarker}`;
  return optimized.length <= 2048 ? optimized : secureUrl;
}
