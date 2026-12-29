import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'My Tickets',
  description: 'View and download your registered Tranquilo QR code event tickets.',
  robots: { index: false, follow: false },
};

export default function TicketsLayout({ children }: { children: React.ReactNode }) {
  return children;
}
