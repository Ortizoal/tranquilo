import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'QR Check-In Scanner',
  description: 'Scan attendee QR code tickets for instant event check-in.',
  robots: { index: false, follow: false },
};

export default function CheckInLayout({ children }: { children: React.ReactNode }) {
  return children;
}
