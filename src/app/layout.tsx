import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import React, { Suspense } from 'react';
import { AuthProvider } from '@/components/AuthProvider';
import { Navbar } from '@/components/Navbar';
import { SetupBanner } from '@/components/SetupBanner';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  variable: '--font-plus-jakarta',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Tranquilo — Department Event Management & QR Check-In',
  description:
    'Host department events, share registration links, issue QR code email tickets, and track live check-ins with executive and volunteer roles.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={plusJakarta.variable}>
      <body className="flex min-h-dvh flex-col bg-[#f8fafb] text-slate-900">
        <AuthProvider>
          <SetupBanner />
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
        </AuthProvider>
      </body>
    </html>
  );
}
