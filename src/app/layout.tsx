import type { Metadata, Viewport } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import React, { Suspense } from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { Navbar, MobileBottomNav } from '@/components/Navbar';
import { SetupBanner } from '@/components/SetupBanner';
import { EmailVerifyBanner } from '@/components/EmailVerifyBanner';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || 'https://tranquilo-nine.vercel.app').replace(
  /\/$/,
  ''
);

export const viewport: Viewport = {
  themeColor: '#0d9488',
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: {
    default: 'Tranquilo — Department Event Management & QR Check-In',
    template: '%s | Tranquilo',
  },
  description:
    'Host department events, share instant registration links, send confirmation emails with QR code tickets, and check attendees in live from any phone.',
  keywords: [
    'Tranquilo',
    'event management',
    'department events',
    'QR code tickets',
    'event check-in',
    'attendance tracking',
    'university events',
    'conference registration',
    'volunteer check-in',
  ],
  authors: [{ name: 'Tranquilo' }],
  creator: 'Tranquilo',
  publisher: 'Tranquilo',
  alternates: {
    canonical: '/',
  },
  openGraph: {
    type: 'website',
    locale: 'en_US',
    url: APP_URL,
    siteName: 'Tranquilo',
    title: 'Tranquilo — Department Event Management & QR Check-In',
    description:
      'Host events, share a single registration link, issue scannable QR code email tickets, and track live check-ins effortlessly.',
    images: [
      {
        url: '/og-image.png',
        width: 1200,
        height: 630,
        alt: 'Tranquilo — Event Hosting, QR Code Ticketing & Live Check-In',
      },
    ],
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Tranquilo — Department Event Management & QR Check-In',
    description:
      'Host events, share a single registration link, issue scannable QR code email tickets, and track live check-ins effortlessly.',
    images: ['/og-image.png'],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      'max-video-preview': -1,
      'max-image-preview': 'large',
      'max-snippet': -1,
    },
  },
  applicationName: 'Tranquilo',
  category: 'productivity',
};

const jsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Tranquilo',
  url: APP_URL,
  logo: `${APP_URL}/logo-icon.png`,
  image: `${APP_URL}/og-image.png`,
  description:
    'Host department events, share instant registration links, send confirmation emails with QR code tickets, and check attendees in live.',
  applicationCategory: 'BusinessApplication',
  operatingSystem: 'Web',
  offers: {
    '@type': 'Offer',
    price: '0',
    priceCurrency: 'USD',
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className="flex min-h-dvh flex-col bg-[#f8fafb] text-slate-900">
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        <AuthProvider>
          <SetupBanner />
          <EmailVerifyBanner />
          <Suspense fallback={<div className="h-16 border-b border-slate-200/80 bg-white" />}>
            <Navbar />
          </Suspense>
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-200 bg-white py-6 text-center text-xs text-slate-500">
            <div className="mx-auto max-w-7xl px-4">
              <p className="font-medium text-slate-700">Tranquilo</p>
              <p className="mt-1">
                Calm, simple event hosting, QR code ticketing, and attendance check-in for your department.
              </p>
            </div>
          </footer>
          <Suspense fallback={null}>
            <MobileBottomNav />
          </Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}
