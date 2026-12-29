import type { Metadata } from 'next';

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Sign in or create your Tranquilo account to host events, check in attendees, and access your QR code tickets.',
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return children;
}
