import type { Metadata } from 'next';
import type React from 'react';
import { fetchPublishedEventBySlug, isServerFirebaseConfigured } from '@/lib/api-security';
import { buildEventOgDescription, isValidEventSlugParam } from '@/lib/og';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;

  if (!isValidEventSlugParam(slug) || !isServerFirebaseConfigured()) {
    return {
      title: 'Event Registration',
    };
  }

  try {
    const event = await fetchPublishedEventBySlug(slug);
    if (!event) {
      return {
        title: 'Event Registration',
      };
    }

    const encodedSlug = encodeURIComponent(event.slug);
    const description = buildEventOgDescription(event);
    const ogImageUrl = `/e/${encodedSlug}/opengraph-image`;

    return {
      title: event.title,
      description,
      alternates: {
        canonical: `/e/${encodedSlug}`,
      },
      openGraph: {
        type: 'website',
        siteName: 'Tranquilo',
        title: event.title,
        description,
        url: `/e/${encodedSlug}`,
        images: [
          {
            url: ogImageUrl,
            width: 1200,
            height: 630,
            alt: `${event.title} event preview`,
          },
        ],
      },
      twitter: {
        card: 'summary_large_image',
        title: event.title,
        description,
        images: [ogImageUrl],
      },
    };
  } catch (err) {
    console.warn('generateMetadata event lookup failed:', err);
    return {
      title: 'Event Registration',
    };
  }
}

export default function EventSlugLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return children;
}
