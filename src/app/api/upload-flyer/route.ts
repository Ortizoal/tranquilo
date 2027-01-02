import { NextResponse } from 'next/server';
import {
  ALLOWED_FLYER_MIME_TYPES,
  MAX_FLYER_BYTES,
  getCloudinaryConfig,
  isValidImageMagicBytes,
  optimizeCloudinaryUrl,
  signCloudinaryParams,
} from '@/lib/cloudinary';
import {
  checkRateLimit,
  getClientIp,
  isSameOriginRequest,
  isServerFirebaseConfigured,
  verifyFirebaseIdToken,
} from '@/lib/api-security';

export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json(
        { uploaded: false, message: 'Forbidden request origin.' },
        { status: 403 }
      );
    }

    if (!isServerFirebaseConfigured()) {
      return NextResponse.json({
        uploaded: false,
        configured: false,
        message: 'Firebase is not configured; using local preview storage.',
      });
    }

    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return NextResponse.json(
        { uploaded: false, message: 'Please sign in with a verified email to upload flyers.' },
        { status: 401 }
      );
    }

    const ip = getClientIp(req);
    const limit = checkRateLimit(`flyer:caller:${caller.uid}:${ip}`, 20, 10 * 60 * 1000);
    if (!limit.allowed) {
      return NextResponse.json(
        { uploaded: false, message: 'Too many uploads. Please wait a few minutes and try again.' },
        { status: 429, headers: { 'Retry-After': String(limit.retryAfterSec) } }
      );
    }

    const config = getCloudinaryConfig();
    if (!config) {
      return NextResponse.json({
        uploaded: false,
        configured: false,
        message: 'External image storage is not configured yet; storing resized flyer inline.',
      });
    }

    const formData = await req.formData();
    const file = formData.get('file');
    if (!(file instanceof File)) {
      return NextResponse.json(
        { uploaded: false, message: 'Missing flyer image file.' },
        { status: 400 }
      );
    }

    if (!ALLOWED_FLYER_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        { uploaded: false, message: 'Only PNG, JPG, or WebP images are allowed.' },
        { status: 400 }
      );
    }

    if (file.size <= 0 || file.size > MAX_FLYER_BYTES) {
      return NextResponse.json(
        { uploaded: false, message: 'Flyer image must be under 4 MB after compression.' },
        { status: 400 }
      );
    }

    const buffer = new Uint8Array(await file.arrayBuffer());
    if (!isValidImageMagicBytes(buffer, file.type)) {
      return NextResponse.json(
        { uploaded: false, message: 'File contents do not match a valid PNG, JPG, or WebP image.' },
        { status: 400 }
      );
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = signCloudinaryParams(
      { folder: config.folder, timestamp },
      config.apiSecret
    );

    const ext = file.type === 'image/png' ? 'png' : file.type === 'image/webp' ? 'webp' : 'jpg';
    const upstreamForm = new FormData();
    upstreamForm.append(
      'file',
      new Blob([buffer], { type: file.type }),
      `flyer-${timestamp}.${ext}`
    );
    upstreamForm.append('api_key', config.apiKey);
    upstreamForm.append('timestamp', String(timestamp));
    upstreamForm.append('folder', config.folder);
    upstreamForm.append('signature', signature);

    const uploadRes = await fetch(
      `https://api.cloudinary.com/v1_1/${encodeURIComponent(config.cloudName)}/image/upload`,
      {
        method: 'POST',
        body: upstreamForm,
        cache: 'no-store',
      }
    );

    const result = (await uploadRes.json().catch(() => null)) as {
      secure_url?: string;
      error?: { message?: string };
    } | null;

    if (!uploadRes.ok || !result?.secure_url) {
      console.error('Cloudinary upload failed:', uploadRes.status, result?.error?.message);
      return NextResponse.json(
        { uploaded: false, message: 'Could not upload flyer image. Please try again.' },
        { status: 502 }
      );
    }

    const optimizedUrl = optimizeCloudinaryUrl(result.secure_url);
    if (!optimizedUrl) {
      console.error('Unexpected Cloudinary secure_url host.');
      return NextResponse.json(
        { uploaded: false, message: 'Image host returned an invalid URL.' },
        { status: 502 }
      );
    }

    return NextResponse.json({
      uploaded: true,
      configured: true,
      url: optimizedUrl,
    });
  } catch (err) {
    console.error('Upload flyer error:', err);
    return NextResponse.json(
      { uploaded: false, message: 'Unexpected error while uploading flyer.' },
      { status: 500 }
    );
  }
}
