'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Calendar,
  Clock,
  MapPin,
  Search,
  Share2,
  Check,
  Users,
  ArrowRight,
  QrCode,
} from 'lucide-react';
import { listPublishedEvents, getUserEventAccess, type UserEventAccess } from '@/lib/store';
import { useAuth } from '@/components/AuthProvider';
import type { TranquiloEvent } from '@/types';
import {
  EVENT_CATEGORIES,
  formatEventDate,
  formatTime,
  getShareableUrl,
} from '@/lib/utils';

export default function HomePage() {
  const { user, emailVerified, loading: authLoading } = useAuth();
  const [events, setEvents] = useState<TranquiloEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<string>('All');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [accessState, setAccessState] = useState<{ uid: string; access: UserEventAccess } | null>(
    null
  );

  useEffect(() => {
    listPublishedEvents()
      .then(setEvents)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, []);

  const ownsLoadedEvent = Boolean(user && events.some((evt) => evt.organizerId === user.uid));
  const access = user && accessState?.uid === user.uid ? accessState.access : null;
  const isVolunteer = Boolean(user && access?.isVolunteer);
  const canScan = Boolean(
    user &&
      (user.role === 'executive' ||
        ownsLoadedEvent ||
        access?.ownsEvent ||
        access?.isVolunteer)
  );

  useEffect(() => {
    if (authLoading || !user || user.role === 'executive') return;
    let active = true;
    getUserEventAccess(user, emailVerified)
      .then((result) => {
        if (active) setAccessState({ uid: user.uid, access: result });
      })
      .catch(() => {
        // Leave scanner shortcut hidden on error
      });
    return () => {
      active = false;
    };
  }, [authLoading, user, emailVerified]);

  const filteredEvents = useMemo(() => {
    return events.filter((evt) => {
      const matchesCat = category === 'All' || evt.category === category;
      const q = search.trim().toLowerCase();
      const matchesSearch =
        !q ||
        evt.title.toLowerCase().includes(q) ||
        evt.venue.toLowerCase().includes(q) ||
        evt.department.toLowerCase().includes(q) ||
        evt.description.toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [events, category, search]);

  const handleCopyLink = async (evt: TranquiloEvent) => {
    const url = getShareableUrl(evt.slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(evt.id);
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      window.prompt('Copy this shareable registration link:', url);
    }
  };

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      {/* Hero */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-teal-950 to-emerald-950 px-6 py-12 text-white shadow-sm sm:px-12 sm:py-16">
        <div className="relative z-10 max-w-2xl">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-teal-200 ring-1 ring-inset ring-white/20">
              Built for your department
            </span>
            {isVolunteer && (
              <span className="inline-flex items-center rounded-full bg-indigo-500/25 px-3 py-1 text-xs font-semibold text-indigo-100 ring-1 ring-inset ring-indigo-300/40">
                Signed in as Volunteer
              </span>
            )}
          </div>
          <h1 className="mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
            Host events, issue QR tickets, check in with ease.
          </h1>
          <p className="mt-4 text-base leading-relaxed text-slate-200 sm:text-lg">
            Share a single registration link. Attendees receive a confirmation email with a unique
            QR code pass that executives and volunteers scan right from their phone.
          </p>
          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-teal-400"
            >
              <span>Host an event</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            {canScan && (
              <Link
                href="/checkin"
                className="inline-flex items-center gap-2 rounded-xl bg-white/10 px-5 py-2.5 text-sm font-semibold text-white ring-1 ring-inset ring-white/25 transition hover:bg-white/20"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                <span>Open QR Scanner</span>
              </Link>
            )}
          </div>
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 right-20 h-72 w-72 rounded-full bg-emerald-400/15 blur-3xl"
        />
      </section>

      {/* Search & Filters */}
      <section className="mt-10">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-slate-900">Upcoming Events</h2>
            <p className="text-sm text-slate-600">
              Browse department events open for registration right now.
            </p>
          </div>

          <div className="relative w-full md:w-80">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="event-search" className="sr-only">
              Search events
            </label>
            <input
              id="event-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search events or venues..."
              className="w-full rounded-xl border border-slate-300 bg-white py-2.5 pl-10 pr-4 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>
        </div>

        {/* Category Pills */}
        <div className="mt-5 flex flex-wrap gap-2">
          {['All', ...EVENT_CATEGORIES].map((cat) => {
            const active = category === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
                }`}
              >
                {cat}
              </button>
            );
          })}
        </div>
      </section>

      {/* Events Grid */}
      <section className="mt-8">
        {loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                className="h-80 animate-pulse rounded-2xl border border-slate-200 bg-white"
              />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <Calendar className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
            <h3 className="mt-3 text-lg font-semibold text-slate-900">No events match your search</h3>
            <p className="mt-1 text-sm text-slate-600">
              Try clearing your filters, or host a new event from the executive dashboard.
            </p>
            <Link
              href="/dashboard"
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Create an event
            </Link>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
            {filteredEvents.map((evt) => {
              const spotsLeft = Math.max(0, evt.capacity - evt.registeredCount);
              const isFull = spotsLeft === 0;
              return (
                <article
                  key={evt.id}
                  className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
                >
                  {evt.flyerUrl ? (
                    <div className="relative h-44 w-full overflow-hidden bg-slate-900">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={evt.flyerUrl}
                        alt={`${evt.title} flyer`}
                        className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent" />
                      <div className="absolute left-4 right-4 top-3 flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white/90 px-2.5 py-0.5 text-xs font-semibold text-slate-900 shadow-sm">
                          {evt.category}
                        </span>
                        <span className="rounded-full bg-slate-950/60 px-2 py-0.5 text-xs font-medium text-white backdrop-blur-sm">
                          {evt.department}
                        </span>
                      </div>
                      <h3 className="absolute bottom-3 left-4 right-4 line-clamp-2 text-lg font-bold leading-snug text-white drop-shadow-sm">
                        {evt.title}
                      </h3>
                    </div>
                  ) : (
                    <div className={`bg-gradient-to-br ${evt.coverColor} p-5 text-white`}>
                      <div className="flex items-center justify-between gap-2">
                        <span className="rounded-full bg-white/20 px-2.5 py-0.5 text-xs font-semibold backdrop-blur-sm">
                          {evt.category}
                        </span>
                        <span className="text-xs font-medium text-white/90">{evt.department}</span>
                      </div>
                      <h3 className="mt-4 line-clamp-2 text-xl font-bold leading-snug">
                        {evt.title}
                      </h3>
                    </div>
                  )}

                  <div className="flex flex-1 flex-col p-5">
                    <p className="line-clamp-2 text-sm text-slate-600">{evt.description}</p>

                    <div className="mt-4 space-y-2 text-sm text-slate-700">
                      <div className="flex items-center gap-2">
                        <Calendar className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span>{formatEventDate(evt.date)}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Clock className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span>
                          {formatTime(evt.startTime)} – {formatTime(evt.endTime)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <MapPin className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span className="truncate">{evt.venue}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Users className="h-4 w-4 shrink-0 text-teal-600" aria-hidden="true" />
                        <span>
                          {evt.registeredCount} / {evt.capacity} registered
                          {isFull && (
                            <span className="ml-2 rounded bg-rose-100 px-1.5 py-0.5 text-xs font-semibold text-rose-700">
                              Full
                            </span>
                          )}
                        </span>
                      </div>
                    </div>

                    <div className="mt-5 flex items-center gap-2 pt-3">
                      <Link
                        href={`/e/${evt.slug}`}
                        className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800"
                      >
                        <span>{isFull ? 'View Event' : 'Register'}</span>
                        <ArrowRight className="h-4 w-4" aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => void handleCopyLink(evt)}
                        title="Copy shareable registration link"
                        aria-label={`Copy shareable link for ${evt.title}`}
                        className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 text-slate-600 transition hover:bg-slate-100 hover:text-teal-700"
                      >
                        {copiedId === evt.id ? (
                          <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        ) : (
                          <Share2 className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
