'use client';

import React, { useEffect, useState, useCallback, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  Share2,
  Check,
  QrCode,
  Download,
  UserPlus,
  X,
  CheckCircle2,
  Pencil,
  ShieldCheck,
  Mail,
} from 'lucide-react';
import {
  addVolunteerToEvent,
  checkInByTicketCode,
  getEventById,
  listRegistrationsForEvent,
  listVolunteersForEvent,
  removeRegistration,
  removeVolunteerFromEvent,
  subscribeToEvent,
  subscribeToRegistrationsForEvent,
  subscribeToVolunteersForEvent,
  type CheckInResult,
} from '@/lib/store';
import { isFirebaseConfigured } from '@/lib/firebase';
import { useAuth } from '@/components/AuthProvider';
import { AttendeeRoster } from '@/components/AttendeeRoster';
import { EditEventModal } from '@/components/EditEventModal';
import { EventBlastModal } from '@/components/EventBlastModal';
import type { EventVolunteer, Registration, TranquiloEvent } from '@/types';
import {
  exportAttendeesCsv,
  formatEventDate,
  formatTime,
  getShareableUrl,
} from '@/lib/utils';

function ManageEventContent() {
  const params = useParams<{ id: string }>();
  const eventId = params?.id;
  const { user, loading: authLoading } = useAuth();

  const [event, setEvent] = useState<TranquiloEvent | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [volunteers, setVolunteers] = useState<EventVolunteer[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [copied, setCopied] = useState(false);
  const [newVolunteerEmail, setNewVolunteerEmail] = useState('');
  const [addingVol, setAddingVol] = useState(false);
  const [volunteerNotice, setVolunteerNotice] = useState('');
  const [saveNotice, setSaveNotice] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [blastOpen, setBlastOpen] = useState(false);

  // Real-time Firestore listeners (only attach registrations/volunteers listeners once auth is settled)
  useEffect(() => {
    if (!eventId || authLoading) return;

    if (isFirebaseConfigured && !user) {
      return;
    }

    let eventResolved = false;
    let regsResolved = false;
    const finishIfReady = () => {
      if (eventResolved && regsResolved) {
        setLoading(false);
      }
    };

    const unsubEvent = subscribeToEvent(
      eventId,
      (evt) => {
        setEvent(evt);
        eventResolved = true;
        finishIfReady();
      },
      (err) => {
        console.error('Event live listener error:', err);
        setLoadError(err.message || 'Unable to load event details.');
        eventResolved = true;
        finishIfReady();
      }
    );

    const unsubRegs = subscribeToRegistrationsForEvent(
      eventId,
      (regs) => {
        setRegistrations(regs);
        regsResolved = true;
        finishIfReady();
      },
      (err) => {
        console.error('Registrations live listener error:', err);
        setLoadError(err.message || 'Unable to load attendee roster.');
        regsResolved = true;
        finishIfReady();
      }
    );

    return () => {
      unsubEvent();
      unsubRegs();
    };
  }, [eventId, authLoading, user]);

  const isOwnerOrExec = Boolean(
    user && event && (user.uid === event.organizerId || user.role === 'executive')
  );

  // Only owners/executives can list the protected volunteers subcollection
  useEffect(() => {
    if (!eventId || !isOwnerOrExec) return;
    const unsubVols = subscribeToVolunteersForEvent(
      eventId,
      (vols) => setVolunteers(vols),
      (err) => console.warn('Volunteers listener notice:', err)
    );
    return () => unsubVols();
  }, [eventId, isOwnerOrExec]);

  const handleManualRefresh = useCallback(async () => {
    if (!eventId) return;
    setRefreshing(true);
    try {
      const [evtRes, regsRes, volsRes] = await Promise.allSettled([
        getEventById(eventId),
        listRegistrationsForEvent(eventId),
        isOwnerOrExec ? listVolunteersForEvent(eventId) : Promise.resolve(null),
      ]);
      if (evtRes.status === 'fulfilled') setEvent(evtRes.value);
      if (regsRes.status === 'fulfilled') setRegistrations(regsRes.value);
      if (volsRes.status === 'fulfilled' && volsRes.value !== null) {
        setVolunteers(volsRes.value);
      }
      if (evtRes.status === 'rejected') {
        console.error('Refresh event error:', evtRes.reason);
      } else if (regsRes.status === 'rejected') {
        console.error('Refresh registrations error:', regsRes.reason);
      } else {
        setLoadError('');
      }
    } catch (err) {
      console.error('Refresh error:', err);
    } finally {
      setRefreshing(false);
    }
  }, [eventId, isOwnerOrExec]);

  const openEditModal = () => {
    if (!isOwnerOrExec) return;
    setSaveNotice('');
    setEditOpen(true);
  };

  const handleEventSaved = (updated: TranquiloEvent) => {
    setEvent(updated);
    setSaveNotice('Event details updated.');
    setTimeout(() => setSaveNotice(''), 3500);
  };

  const handleCopy = async () => {
    if (!event) return;
    const url = getShareableUrl(event.slug);
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this shareable link:', url);
    }
  };

  const handleAddVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!event || !isOwnerOrExec || !newVolunteerEmail.trim()) return;
    const targetEmail = newVolunteerEmail.trim().toLowerCase();
    setAddingVol(true);
    setVolunteerNotice('');
    try {
      const added = await addVolunteerToEvent(event.id, targetEmail, user?.uid);
      if (added && !isFirebaseConfigured) {
        setVolunteers((prev) =>
          prev.some((v) => v.email === added.email)
            ? prev
            : [...prev, added].sort((a, b) => a.email.localeCompare(b.email))
        );
      }
      setNewVolunteerEmail('');

      // Send volunteer access invitation email
      try {
        const { getFirebaseAuth } = await import('@/lib/firebase');
        const idToken = await getFirebaseAuth()?.currentUser?.getIdToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;

        const res = await fetch('/api/send-volunteer-invite', {
          method: 'POST',
          headers,
          body: JSON.stringify({
            volunteerEmail: targetEmail,
            eventId: event.id,
            eventTitle: event.title,
            eventDate: formatEventDate(event.date),
            eventStartTime: formatTime(event.startTime),
            eventVenue: event.venue,
            inviterName: user?.displayName || event.organizerName,
            inviterEmail: user?.email,
          }),
        });
        const data = (await res.json()) as { sent?: boolean; message?: string };
        setVolunteerNotice(
          data.message ||
            (data.sent
              ? `Invitation email sent to ${targetEmail}.`
              : `Added ${targetEmail} as volunteer.`)
        );
      } catch {
        setVolunteerNotice(`Added ${targetEmail}, but could not send the invite email.`);
      }
    } catch (err) {
      setVolunteerNotice(
        err instanceof Error ? err.message : 'Could not add volunteer. Please try again.'
      );
    } finally {
      setAddingVol(false);
    }
  };

  const handleRemoveVolunteer = async (email: string) => {
    if (!event || !isOwnerOrExec) return;
    await removeVolunteerFromEvent(event.id, email);
    if (!isFirebaseConfigured) {
      setVolunteers((prev) => prev.filter((v) => v.email !== email));
    }
  };

  const handleManualCheckIn = async (reg: Registration): Promise<CheckInResult> => {
    if (!event) {
      return { status: 'not_found', message: 'Event is not loaded yet.' };
    }
    if (reg.checkedIn) {
      return {
        status: 'already_checked_in',
        message: `${reg.attendeeName} was already checked in.`,
        registration: reg,
      };
    }
    const res = await checkInByTicketCode({
      rawCode: reg.ticketCode,
      checkedInBy: user?.email || 'executive@department.edu',
      checkedInByUid: user?.uid,
      expectedEventId: event.id,
    });
    if (res.status === 'success' && !isFirebaseConfigured) {
      await handleManualRefresh();
    }
    return res;
  };

  const handleRemoveRegistration = async (reg: Registration) => {
    if (!event || !isOwnerOrExec) {
      return { deleted: false, wasCheckedIn: false };
    }
    const res = await removeRegistration({
      eventId: event.id,
      registrationId: reg.id,
    });
    if (res.deleted && !isFirebaseConfigured) {
      await handleManualRefresh();
    }
    return res;
  };

  if (isFirebaseConfigured && !authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Sign in required</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your executive or volunteer account to manage this event.
        </p>
        <Link
          href="/auth"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
        >
          Sign in
        </Link>
      </div>
    );
  }

  if (loading || authLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-12">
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
        {loadError && <p className="mt-2 text-sm text-slate-600">{loadError}</p>}
        <Link
          href="/dashboard"
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to dashboard
        </Link>
      </div>
    );
  }

  const checkedInCount = registrations.filter((r) => r.checkedIn).length;
  const checkInRate =
    registrations.length > 0 ? Math.round((checkedInCount / registrations.length) * 100) : 0;
  const shareUrl = getShareableUrl(event.slug);

  return (
    <div className="mx-auto max-w-7xl px-4 pb-24 pt-8 sm:px-6 lg:px-8 lg:pb-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to dashboard</span>
        </Link>
        <div className="flex flex-wrap gap-2">
          {isOwnerOrExec && (
            <>
              <button
                type="button"
                onClick={openEditModal}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Edit event</span>
              </button>
              <button
                type="button"
                onClick={() => setBlastOpen(true)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Mail className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Email attendees</span>
              </button>
              <button
                type="button"
                onClick={() => exportAttendeesCsv(event.title, registrations)}
                disabled={registrations.length === 0}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Export CSV</span>
              </button>
            </>
          )}
          <Link
            href={`/checkin?eventId=${event.id}`}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Launch QR Scanner</span>
          </Link>
        </div>
      </div>

      {saveNotice && (
        <div
          role="status"
          className="mb-4 flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-900"
        >
          <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
          <span>{saveNotice}</span>
        </div>
      )}

      {/* Header Card */}
      <section className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
        <div className="flex flex-col gap-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-start gap-4">
            {event.flyerUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={event.flyerUrl}
                alt={`${event.title} flyer`}
                className="hidden h-20 w-20 shrink-0 rounded-2xl border border-slate-200 object-cover sm:block"
              />
            )}
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200">
                  {event.category}
                </span>
                {event.status !== 'published' && (
                  <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold capitalize text-amber-800 ring-1 ring-inset ring-amber-200">
                    {event.status}
                  </span>
                )}
              </div>
              <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">{event.title}</h1>
              <p className="mt-1 text-sm text-slate-600">
                {formatEventDate(event.date)} · {formatTime(event.startTime)} –{' '}
                {formatTime(event.endTime)} · {event.venue}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4 rounded-2xl bg-slate-50 p-4 text-center">
            <div>
              <p className="text-xs font-medium text-slate-500">Registered</p>
              <p className="mt-1 text-2xl font-bold text-slate-900">{registrations.length}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Checked In</p>
              <p className="mt-1 text-2xl font-bold text-emerald-700">{checkedInCount}</p>
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Turnout</p>
              <p className="mt-1 text-2xl font-bold text-teal-700">{checkInRate}%</p>
            </div>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-6">
          <div className="mb-1.5 flex justify-between text-xs font-medium text-slate-600">
            <span>Check-in progress</span>
            <span>
              {checkedInCount} of {registrations.length} attendees arrived (cap {event.capacity})
            </span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all"
              style={{ width: `${checkInRate}%` }}
            />
          </div>
        </div>

        {/* Shareable Link Box */}
        <div className="mt-6 flex flex-col gap-2 rounded-2xl border border-teal-200 bg-teal-50/70 p-4 sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wider text-teal-900">
              Shareable Registration Link
            </p>
            <p className="mt-0.5 truncate font-mono text-xs text-teal-800">{shareUrl}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Copy link</span>
              </>
            )}
          </button>
        </div>
      </section>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
        {/* Attendee Roster */}
        <AttendeeRoster
          eventId={event.id}
          eventTitle={event.title}
          registrations={registrations}
          isLive={isFirebaseConfigured}
          refreshing={refreshing}
          canRemove={isOwnerOrExec}
          onRefresh={handleManualRefresh}
          onCheckIn={handleManualCheckIn}
          onRemove={handleRemoveRegistration}
        />

        {/* Volunteer Access Control */}
        {isOwnerOrExec ? (
          <aside className="h-fit rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-teal-600" aria-hidden="true" />
              <h2 className="text-lg font-bold text-slate-900">Volunteer Access</h2>
            </div>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              Add volunteers by email. Anyone listed here can sign in and scan QR tickets to check
              attendees into this event.
            </p>

            <form onSubmit={handleAddVolunteer} className="mt-4 flex gap-2">
              <label htmlFor="volunteer-email" className="sr-only">
                Volunteer email
              </label>
              <input
                id="volunteer-email"
                type="email"
                required
                value={newVolunteerEmail}
                onChange={(e) => setNewVolunteerEmail(e.target.value)}
                placeholder="volunteer@department.edu"
                className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs text-slate-900 focus:border-teal-600 focus:outline-none"
              />
              <button
                type="submit"
                disabled={addingVol}
                className="shrink-0 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 disabled:opacity-60"
              >
                {addingVol ? 'Adding...' : 'Add'}
              </button>
            </form>

            {volunteerNotice && (
              <p
                role="status"
                className="mt-3 rounded-xl border border-teal-200 bg-teal-50 px-3 py-2 text-[11px] font-medium text-teal-900"
              >
                {volunteerNotice}
              </p>
            )}

            <ul className="mt-4 space-y-2">
              {volunteers.length === 0 ? (
                <li className="rounded-xl bg-slate-50 px-3 py-4 text-center text-xs text-slate-500">
                  No volunteers assigned yet.
                </li>
              ) : (
                volunteers.map(({ email }) => (
                  <li
                    key={email}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs"
                  >
                    <span className="truncate font-medium text-slate-800">{email}</span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveVolunteer(email)}
                      aria-label={`Remove volunteer ${email}`}
                      className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </li>
                ))
              )}
            </ul>
          </aside>
        ) : (
          <aside className="h-fit rounded-3xl border border-indigo-200 bg-indigo-50/70 p-6 shadow-sm">
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-5 w-5 text-indigo-700" aria-hidden="true" />
              <h2 className="text-lg font-bold text-indigo-950">Volunteer Access</h2>
            </div>
            <p className="mt-2 text-xs leading-relaxed text-indigo-900">
              You have check-in access for this event. You can scan QR tickets and check attendees
              in manually.
            </p>
            <p className="mt-2 text-xs leading-relaxed text-indigo-800">
              Editing event details, deleting the event, exporting attendee lists, and managing
              volunteers are reserved for the event host.
            </p>
          </aside>
        )}
      </div>

      {/* Edit Event Modal */}
      {isOwnerOrExec && editOpen && (
        <EditEventModal
          event={event}
          registeredCount={registrations.length}
          onClose={() => setEditOpen(false)}
          onSaved={(updated) => {
            handleEventSaved(updated);
            setEditOpen(false);
          }}
        />
      )}

      {/* Email Attendees Modal */}
      {isOwnerOrExec && blastOpen && (
        <EventBlastModal
          event={event}
          registrations={registrations}
          senderEmail={user?.email || ''}
          onClose={() => setBlastOpen(false)}
        />
      )}

      {/* Floating thumb-friendly QR scanner shortcut on mobile */}
      <Link
        href={`/checkin?eventId=${event.id}`}
        aria-label="Scan QR ticket"
        className="no-print fixed bottom-5 right-5 z-30 inline-flex items-center gap-2 rounded-full bg-teal-700 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-900/25 ring-1 ring-white/20 transition hover:bg-teal-800 active:scale-95 lg:hidden"
      >
        <QrCode className="h-4 w-4" aria-hidden="true" />
        <span>Scan QR</span>
      </Link>
    </div>
  );
}

export default function ManageEventPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12">
          <div className="h-96 animate-pulse rounded-3xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <ManageEventContent />
    </Suspense>
  );
}
