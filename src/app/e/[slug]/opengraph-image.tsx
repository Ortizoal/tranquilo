import { ImageResponse } from 'next/og';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fetchPublishedEventBySlug, isServerFirebaseConfigured } from '@/lib/api-security';
import { getSafeOgFlyerDataUrl, isValidEventSlugParam, truncateText } from '@/lib/og';
import { formatEventDate, formatTime } from '@/lib/utils';

export const alt = 'Tranquilo Event Preview';
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = 'image/png';

async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const buffer = await readFile(join(process.cwd(), 'public', 'logo-icon.png'));
    return `data:image/png;base64,${buffer.toString('base64')}`;
  } catch {
    return null;
  }
}

export default async function EventOpenGraphImage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const logoSrc = await loadLogoDataUrl();

  let event = null;
  if (isValidEventSlugParam(slug) && isServerFirebaseConfigured()) {
    try {
      event = await fetchPublishedEventBySlug(slug);
    } catch (err) {
      console.warn('opengraph-image event lookup failed:', err);
    }
  }

  const title = event?.title
    ? truncateText(event.title, 74)
    : 'Department Event Registration';
  const category = event?.category ? truncateText(event.category, 28) : 'Event';
  const department = event?.department ? truncateText(event.department, 38) : 'Tranquilo';
  const whenParts = event
    ? [formatEventDate(event.date), formatTime(event.startTime)].filter(Boolean)
    : [];
  const whenLabel = whenParts.join(' · ');
  const venueLabel = event?.venue ? truncateText(event.venue, 58) : '';
  const flyerSrc = getSafeOgFlyerDataUrl(event?.flyerUrl);

  return new ImageResponse(
    (
      <div
        style={{
          width: '100%',
          height: '100%',
          display: 'flex',
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'stretch',
          background: 'linear-gradient(135deg, #0f172a 0%, #115e59 62%, #0d9488 100%)',
          padding: '56px',
          color: '#ffffff',
          fontFamily: 'sans-serif',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            flex: 1,
            paddingRight: flyerSrc ? '44px' : '0px',
          }}
        >
          {/* Brand row */}
          <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center', gap: '14px' }}>
            {logoSrc ? (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: '#ffffff',
                  borderRadius: '14px',
                  padding: '8px',
                  width: '54px',
                  height: '54px',
                }}
              >
                <img
                  src={logoSrc}
                  alt="Tranquilo"
                  width={38}
                  height={38}
                  style={{ width: '38px', height: '38px', objectFit: 'contain' }}
                />
              </div>
            ) : null}
            <div style={{ display: 'flex', flexDirection: 'column' }}>
              <div style={{ fontSize: '28px', fontWeight: 700, letterSpacing: '-0.02em' }}>
                Tranquilo
              </div>
              <div style={{ fontSize: '15px', color: 'rgba(204, 251, 241, 0.85)' }}>
                {department}
              </div>
            </div>
          </div>

          {/* Main event details */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            <div style={{ display: 'flex', flexDirection: 'row', gap: '10px' }}>
              <div
                style={{
                  display: 'flex',
                  background: 'rgba(255, 255, 255, 0.16)',
                  border: '1px solid rgba(255, 255, 255, 0.25)',
                  borderRadius: '999px',
                  padding: '8px 18px',
                  fontSize: '18px',
                  fontWeight: 600,
                }}
              >
                {category}
              </div>
            </div>

            <div
              style={{
                fontSize: flyerSrc ? '52px' : '64px',
                fontWeight: 800,
                lineHeight: 1.08,
                letterSpacing: '-0.03em',
                color: '#ffffff',
              }}
            >
              {title}
            </div>

            {whenLabel || venueLabel ? (
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                  fontSize: '24px',
                  color: 'rgba(240, 253, 250, 0.92)',
                }}
              >
                {whenLabel ? <div style={{ display: 'flex' }}>{whenLabel}</div> : null}
                {venueLabel ? (
                  <div style={{ display: 'flex', color: 'rgba(204, 251, 241, 0.88)' }}>
                    {venueLabel}
                  </div>
                ) : null}
              </div>
            ) : (
              <div style={{ display: 'flex', fontSize: '24px', color: 'rgba(204, 251, 241, 0.9)' }}>
                Register online and get your scannable QR code ticket instantly.
              </div>
            )}
          </div>

          {/* CTA badge */}
          <div style={{ display: 'flex', flexDirection: 'row', alignItems: 'center' }}>
            <div
              style={{
                display: 'flex',
                background: '#ffffff',
                color: '#0f766e',
                borderRadius: '14px',
                padding: '12px 24px',
                fontSize: '20px',
                fontWeight: 700,
              }}
            >
              Register free · Instant QR ticket
            </div>
          </div>
        </div>

        {flyerSrc ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '390px',
              height: '518px',
              borderRadius: '26px',
              overflow: 'hidden',
              background: 'rgba(15, 23, 42, 0.55)',
              border: '2px solid rgba(255, 255, 255, 0.2)',
              flexShrink: 0,
            }}
          >
            <img
              src={flyerSrc}
              alt={title}
              width={390}
              height={518}
              style={{
                width: '390px',
                height: '518px',
                objectFit: 'cover',
              }}
            />
          </div>
        ) : null}
      </div>
    ),
    {
      ...size,
    }
  );
}
