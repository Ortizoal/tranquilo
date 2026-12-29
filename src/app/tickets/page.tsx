'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Ticket, ArrowRight } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { listMyTickets, listAllDemoTickets } from '@/lib/store';
import { QRTicketCard } from '@/components/QRTicketCard';
import type { Registration } from '@/types';

export default function MyTicketsPage() {
  const { user, loading: authLoading, isDemoMode } = useAuth();
  const [tickets, setTickets] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (authLoading) return;
    const load = async () => {
      setLoading(true);
      try {
        if (user) {
          const data = await listMyTickets(user);
          setTickets(data);
        } else if (isDemoMode) {
          setTickets(await listAllDemoTickets());
        } else {
          setTickets([]);
        }
      } catch (err) {
        console.error('Failed to load tickets:', err);
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [user, authLoading, isDemoMode]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">My Tickets</h1>
          <p className="mt-1 text-sm text-slate-600">
            {user
              ? `Event passes registered under ${user.email}`
              : isDemoMode
                ? 'Showing sample preview tickets. Sign in to filter by your own email.'
                : 'Sign in to view all of your registered QR code tickets.'}
          </p>
        </div>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <span>Browse events</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </div>

      {!user && !isDemoMode && !authLoading ? (
        <div className="mt-10 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">Sign in to access your passes</h2>
          <p className="mt-1 text-sm text-slate-600">
            Use the same email address you registered with to pull up your QR tickets anytime.
          </p>
          <Link
            href="/auth"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Sign in / Create account
          </Link>
        </div>
      ) : loading ? (
        <div className="mt-8 space-y-5">
          {[1, 2].map((n) => (
            <div key={n} className="h-60 animate-pulse rounded-2xl border border-slate-200 bg-white" />
          ))}
        </div>
      ) : tickets.length === 0 ? (
        <div className="mt-10 rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
          <Ticket className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
          <h2 className="mt-3 text-lg font-semibold text-slate-900">No tickets yet</h2>
          <p className="mt-1 text-sm text-slate-600">
            Register for an upcoming department event to receive your QR code pass.
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
          >
            Explore events
          </Link>
        </div>
      ) : (
        <div className="mt-8 space-y-6">
          {tickets.map((t) => (
            <QRTicketCard key={t.id} registration={t} />
          ))}
        </div>
      )}
    </div>
  );
}
