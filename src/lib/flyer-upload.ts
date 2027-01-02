import { getFirebaseAuth } from './firebase';
import { compressImageToDataUrl } from './utils';

const ALLOWED_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_SOURCE_BYTES = 8 * 1024 * 1024;

export interface FlyerUploadResult {
  url: string;
  storage: 'cloudinary' | 'inline';
}

async function compressImageToBlob(
  file: File,
  maxWidth = 1400,
  quality = 0.82
): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(file);
          return;
        }
        const outputType = file.type === 'image/png' ? 'image/jpeg' : file.type;
        if (file.type === 'image/png' && outputType === 'image/jpeg') {
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, width, height);
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (blob) resolve(blob);
            else resolve(file);
          },
          outputType === 'image/webp' ? 'image/webp' : 'image/jpeg',
          quality
        );
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function uploadFlyerImage(file: File): Promise<FlyerUploadResult> {
  if (!ALLOWED_TYPES.has(file.type)) {
    throw new Error('Please select a valid image file (PNG, JPG, or WebP).');
  }
  if (file.size > MAX_SOURCE_BYTES) {
    throw new Error('Image is too large. Please pick a file under 8 MB.');
  }

  const auth = getFirebaseAuth();
  const currentUser = auth?.currentUser;

  if (currentUser) {
    const blob = await compressImageToBlob(file, 1400, 0.82);
    const idToken = await currentUser.getIdToken();
    const formData = new FormData();
    const ext = blob.type === 'image/webp' ? 'webp' : blob.type === 'image/png' ? 'png' : 'jpg';
    formData.append('file', blob, `flyer.${ext}`);

    const res = await fetch('/api/upload-flyer', {
      method: 'POST',
      headers: { Authorization: `Bearer ${idToken}` },
      body: formData,
    });

    const data = (await res.json().catch(() => null)) as {
      uploaded?: boolean;
      configured?: boolean;
      url?: string;
      message?: string;
    } | null;

    if (res.ok && data?.uploaded && data.url) {
      return { url: data.url, storage: 'cloudinary' };
    }

    // Transparent fallback before Cloudinary env vars are set in Vercel
    if (res.ok && data?.configured === false) {
      const inlineUrl = await compressImageToDataUrl(file, 1200, 0.8);
      return { url: inlineUrl, storage: 'inline' };
    }

    throw new Error(data?.message || 'Could not upload flyer image. Please try again.');
  }

  // Demo mode (no Firebase auth)
  const inlineUrl = await compressImageToDataUrl(file, 1200, 0.8);
  return { url: inlineUrl, storage: 'inline' };
}
