'use client';

import React, { useEffect, useState, useSyncExternalStore, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  Clock,
  MapPin,
  Users,
  CheckCircle2,
  ExternalLink,
} from 'lucide-react';
import {
  getEventBySlug,
  registerForEvent,
  updateRegistrationEmailStatus,
} from '@/lib/store';
import { useAuth } from '@/components/AuthProvider';
import { QRTicketCard } from '@/components/QRTicketCard';
import { ShareEventActions } from '@/components/ShareEventActions';
import { buildVenueLink, getEventTimingBadge, type EventTimingState } from '@/lib/event-time';
import type { TranquiloEvent, Registration, SendTicketResponse } from '@/types';
import {
  formatEventDate,
  formatTime,
  PROGRAM_SUGGESTIONS,
} from '@/lib/utils';

const subscribeMinuteTick = (callback: () => void) => {
  const timer = window.setInterval(callback, 60_000);
  return () => window.clearInterval(timer);
};
const getMinuteSnapshot = () => Math.floor(Date.now() / 60_000);
const getServerMinuteSnapshot = () => null;

const TIMING_BADGE_CLASSES: Record<EventTimingState, string> = {
  live: 'bg-emerald-500/25 text-emerald-100 ring-1 ring-inset ring-emerald-300/40',
  today: 'bg-amber-400/25 text-amber-50 ring-1 ring-inset ring-amber-200/40',
  upcoming: 'bg-teal-400/20 text-teal-50 ring-1 ring-inset ring-teal-200/35',
  ended: 'bg-slate-500/30 text-slate-200 ring-1 ring-inset ring-white/20',
};

function EventShareContent() {
  const params = useParams<{ slug: string }>();
  const slug = params?.slug;
  const { user, emailVerified } = useAuth();

  const [event, setEvent] = useState<TranquiloEvent | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const minuteBucket = useSyncExternalStore(
    subscribeMinuteTick,
    getMinuteSnapshot,
    getServerMinuteSnapshot
  );

  // Registration form state (null means untouched — auto-fills from signed-in non-host account)
  const [attendeeNameInput, setAttendeeNameInput] = useState<string | null>(null);
  const [attendeeEmailInput, setAttendeeEmailInput] = useState<string | null>(null);
  const [contact, setContact] = useState('');
  const [program, setProgram] = useState('');
  const [website, setWebsite] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [ticket, setTicket] = useState<Registration | null>(null);
  const [emailMessage, setEmailMessage] = useState('');

  useEffect(() => {
    if (!slug) return;
    let active = true;
    getEventBySlug(slug)
      .then((loaded) => {
        if (!active) return;
        setLoadError('');
        setEvent(loaded);
      })
      .catch((err) => {
        if (!active) return;
        console.error('Failed to load event:', err);
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Could not load this event. Please check your connection and try again.'
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [slug]);

  const isHost = Boolean(user && event && user.uid === event.organizerId);
  const attendeeName = attendeeNameInput ?? (user && event && !isHost ? user.displayName : '');
  const attendeeEmail = attendeeEmailInput ?? (user && event && !isHost ? user.email : '');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event) return;
    setError('');

    const normalizedEmail = attendeeEmail.trim().toLowerCase();
    if (isHost && user && normalizedEmail === user.email.toLowerCase()) {
      setError(
        'As the host of this event, you cannot register with your own email. Enter another attendee’s details to register them on their behalf.'
      );
      return;
    }

    setSubmitting(true);

    try {
      // Only attach userId when the signed-in user has a verified email matching their registration email
      const matchingUserId =
        user && emailVerified && normalizedEmail === user.email.toLowerCase() ? user.uid : null;

      const reg = await registerForEvent({
        event,
        attendeeName,
        attendeeEmail: normalizedEmail,
        contact,
        program,
        userId: matchingUserId,
      });

      // Dispatch confirmation email + QR ticket via Vercel API route
      let finalEmailStatus: Registration['emailStatus'] = 'preview';
      let msg =
        'Your ticket is ready! Save or screenshot your QR code below for quick check-in.';
      try {
        const res = await fetch('/api/send-ticket', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            attendeeName: reg.attendeeName,
            attendeeEmail: reg.attendeeEmail,
            eventTitle: reg.eventTitle,
            eventDate: formatEventDate(reg.eventDate),
            eventStartTime: formatTime(reg.eventStartTime),
            eventVenue: reg.eventVenue,
            eventSlug: reg.eventSlug,
            ticketCode: reg.ticketCode,
            contact: reg.contact,
            program: reg.program,
            website,
          }),
        });
        const data = (await res.json()) as SendTicketResponse;
        if (data.sent) {
          finalEmailStatus = 'sent';
          msg = data.message;
        } else if (data.previewMode) {
          finalEmailStatus = 'preview';
          msg = data.message;
        } else {
          finalEmailStatus = 'failed';
          msg = data.message;
        }
      } catch {
        finalEmailStatus = 'preview';
      }

      // Only event organizer/executives have permission to update emailStatus on Firestore
      if (user && (user.uid === event.organizerId || user.role === 'executive')) {
        try {
          await updateRegistrationEmailStatus(reg.id, finalEmailStatus);
        } catch {
          // Non-critical metadata update
        }
      }
      setEmailMessage(msg);
      setTicket({ ...reg, emailStatus: finalEmailStatus });
      setEvent((prev) =>
        prev ? { ...prev, registeredCount: prev.registeredCount + 1 } : prev
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Could not complete registration. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-12">
        <div className="h-96 animate-pulse rounded-3xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">
          {loadError ? 'Unable to load event' : 'Event not found'}
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          {loadError ||
            'This registration link may be incorrect or the event may have been removed.'}
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Browse all events</span>
        </Link>
      </div>
    );
  }

  const isFull = event.registeredCount >= event.capacity;
  const eventTiming =
    minuteBucket !== null ? getEventTimingBadge(event, new Date(minuteBucket * 60_000)) : null;
  const venueLink = buildVenueLink(event.venue);
  const timingBadge = eventTiming ? (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold backdrop-blur-sm ${TIMING_BADGE_CLASSES[eventTiming.state]}`}
    >
      {eventTiming.state === 'live' && (
        <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-300" aria-hidden="true" />
      )}
      <span>{eventTiming.label}</span>
    </span>
  ) : null;

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <div className="mb-5 flex items-center justify-between gap-4">
        {user ? (
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>All events</span>
          </Link>
        ) : (
          <span />
        )}
        <ShareEventActions event={event} compact />
      </div>

      {/* Confirmation Ticket View */}
      {ticket ? (
        <div className="space-y-6">
          <div className="flex items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
            <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-600" aria-hidden="true" />
            <div>
              <h1 className="text-xl font-bold">You&apos;re registered for {event.title}!</h1>
              <p className="mt-1 text-sm text-emerald-800">{emailMessage}</p>
            </div>
          </div>

          <QRTicketCard
            registration={ticket}
            emailMessage={emailMessage}
            eventEndTime={event.endTime}
          />

          <div className="no-print flex flex-wrap justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                setTicket(null);
                setAttendeeNameInput('');
                setAttendeeEmailInput('');
                setContact('');
                setProgram('');
              }}
              className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Register another attendee
            </button>
            <Link
              href="/tickets"
              className="rounded-xl bg-teal-700 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-800"
            >
              View my tickets
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid gap-8 lg:grid-cols-[1.25fr_0.9fr]">
          {/* Event Details */}
          <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            {event.flyerUrl ? (
              <div className="overflow-hidden bg-slate-950">
                <div className="flex justify-center bg-gradient-to-b from-slate-900 to-slate-950 p-4 sm:p-6">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={event.flyerUrl}
                    alt={`${event.title} flyer`}
                    className="max-h-[540px] w-auto rounded-2xl object-contain shadow-2xl"
                  />
                </div>
                <div className="px-6 pb-6 pt-2 text-white sm:px-8">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                      {event.category}
                    </span>
                    <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                      {event.department}
                    </span>
                    {timingBadge}
                  </div>
                  <h1 className="mt-3 text-3xl font-bold leading-tight">{event.title}</h1>
                  <p className="mt-1 text-sm text-white/90">Hosted by {event.organizerName}</p>
                </div>
              </div>
            ) : (
              <div className={`bg-gradient-to-br ${event.coverColor} px-6 py-8 text-white sm:px-8`}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/20 px-3 py-1 text-xs font-semibold backdrop-blur-sm">
                    {event.category}
                  </span>
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-medium">
                    {event.department}
                  </span>
                  {timingBadge}
                </div>
                <h1 className="mt-4 text-3xl font-bold leading-tight">{event.title}</h1>
                <p className="mt-2 text-sm text-white/90">Hosted by {event.organizerName}</p>
              </div>
            )}

            <div className="space-y-6 p-6 sm:p-8">
              <div className="grid gap-4 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2">
                <div className="flex items-start gap-3">
                  <Calendar className="mt-0.5 h-5 w-5 text-teal-600" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium text-slate-500">Date</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {formatEventDate(event.date)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Clock className="mt-0.5 h-5 w-5 text-teal-600" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium text-slate-500">Time</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {formatTime(event.startTime)} – {formatTime(event.endTime)}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <MapPin className="mt-0.5 h-5 w-5 text-teal-600" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium text-slate-500">Venue</p>
                    <p className="text-sm font-semibold text-slate-900">{event.venue}</p>
                    {venueLink && (
                      <a
                        href={venueLink.href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-teal-700 hover:text-teal-800 hover:underline"
                      >
                        <span>{venueLink.label}</span>
                        <ExternalLink className="h-3 w-3" aria-hidden="true" />
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex items-start gap-3">
                  <Users className="mt-0.5 h-5 w-5 text-teal-600" aria-hidden="true" />
                  <div>
                    <p className="text-xs font-medium text-slate-500">Attendance</p>
                    <p className="text-sm font-semibold text-slate-900">
                      {event.registeredCount} / {event.capacity} registered
                    </p>
                  </div>
                </div>
              </div>

              <div>
                <h2 className="text-base font-bold text-slate-900">About this event</h2>
                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {event.description}
                </p>
              </div>
            </div>
          </div>

          {/* Registration Form */}
          <div className="h-fit rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-7">
            <h2 className="text-xl font-bold text-slate-900">Register for this event</h2>
            <p className="mt-1 text-sm text-slate-600">
              You&apos;ll receive a confirmation email with your scannable QR code ticket.
            </p>

            {eventTiming?.state === 'ended' && (
              <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                <strong>Note:</strong> This event&apos;s scheduled time has already passed.
              </div>
            )}

            {isHost && (
              <div className="mt-4 rounded-xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-900">
                <strong>You&apos;re hosting this event.</strong> Your details aren&apos;t pre-filled — enter
                another attendee&apos;s info below to register them on their behalf.
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="mt-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
              >
                {error}
              </div>
            )}

            {isFull ? (
              <div className="mt-5 rounded-2xl border border-rose-200 bg-rose-50 p-5 text-center">
                <p className="font-semibold text-rose-900">This event has reached full capacity.</p>
                <p className="mt-1 text-xs text-rose-700">
                  Please contact {event.organizerName} or your department executives for assistance.
                </p>
              </div>
            ) : (
              <form onSubmit={handleRegister} className="mt-5 space-y-4">
                <div>
                  <label htmlFor="reg-name" className="block text-sm font-medium text-slate-700">
                    Full name
                  </label>
                  <input
                    id="reg-name"
                    type="text"
                    required
                    value={attendeeName}
                    onChange={(e) => setAttendeeNameInput(e.target.value)}
                    placeholder="e.g. Kwame Boateng"
                    className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                  <p className="field-error mt-1 text-xs text-rose-600">
                    Please enter your full name.
                  </p>
                </div>

                <div>
                  <label htmlFor="reg-email" className="block text-sm font-medium text-slate-700">
                    Email address
                  </label>
                  <input
                    id="reg-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={attendeeEmail}
                    onChange={(e) => setAttendeeEmailInput(e.target.value)}
                    placeholder="you@student.edu"
                    className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                  <p className="field-error mt-1 text-xs text-rose-600">
                    Please enter a valid email address to receive your QR ticket.
                  </p>
                </div>

                <div>
                  <label htmlFor="reg-contact" className="block text-sm font-medium text-slate-700">
                    Contact (Phone number)
                  </label>
                  <input
                    id="reg-contact"
                    type="tel"
                    required
                    autoComplete="tel"
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder="e.g. 024 555 0142"
                    className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                  <p className="field-error mt-1 text-xs text-rose-600">
                    Please enter your phone contact.
                  </p>
                </div>

                <div>
                  <label htmlFor="reg-program" className="block text-sm font-medium text-slate-700">
                    Class or Program
                  </label>
                  <input
                    id="reg-program"
                    type="text"
                    required
                    list="tranquilo-program-list"
                    value={program}
                    onChange={(e) => setProgram(e.target.value)}
                    placeholder="e.g. Cybersecurity, Applied Informatics, Diploma in IT"
                    className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
                  />
                  <datalist id="tranquilo-program-list">
                    {PROGRAM_SUGGESTIONS.map((item) => (
                      <option key={item} value={item} />
                    ))}
                  </datalist>
                  <p className="field-error mt-1 text-xs text-rose-600">
                    Please enter your class or program.
                  </p>
                </div>

                {/* Invisible honeypot field to deter automated spam bots */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute -left-[9999px] h-0 w-0 overflow-hidden"
                >
                  <label htmlFor="reg-website">Website</label>
                  <input
                    id="reg-website"
                    name="website"
                    type="text"
                    tabIndex={-1}
                    autoComplete="off"
                    value={website}
                    onChange={(e) => setWebsite(e.target.value)}
                  />
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full rounded-xl bg-teal-700 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:opacity-60"
                >
                  {submitting ? 'Generating your QR ticket...' : 'Complete Registration'}
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function EventSharePage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-12">
          <div className="h-96 animate-pulse rounded-3xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <EventShareContent />
    </Suspense>
  );
}
