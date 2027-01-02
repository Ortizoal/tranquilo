'use client';

import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Plus,
  QrCode,
  Users,
  Calendar,
  Trash2,
  ExternalLink,
  Settings2,
  ShieldCheck,
  X,
  ImagePlus,
  CopyPlus,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { ShareEventActions } from '@/components/ShareEventActions';
import { createEvent, deleteEvent, listManagedEvents } from '@/lib/store';
import type { EventCategory, TranquiloEvent } from '@/types';
import {
  COVER_THEMES,
  EVENT_CATEGORIES,
  compressImageToDataUrl,
  formatEventDate,
  formatTime,
  getNextCloneDate,
  slugify,
} from '@/lib/utils';

function DashboardContent() {
  const searchParams = useSearchParams();
  const cloneIdParam = searchParams.get('clone');
  const handledCloneRef = useRef<string | null>(null);
  const { user, emailVerified, loading: authLoading, isDemoMode, signInAsDemo } = useAuth();
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [events, setEvents] = useState<TranquiloEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  // Create event form state
  const [clonedFromTitle, setClonedFromTitle] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [customSlug, setCustomSlug] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<EventCategory>('Workshop');
  const [date, setDate] = useState('2027-02-15');
  const [startTime, setStartTime] = useState('10:00');
  const [endTime, setEndTime] = useState('12:00');
  const [venue, setVenue] = useState('');
  const [department, setDepartment] = useState('Computer Science');
  const [capacity, setCapacity] = useState(100);
  const [coverColor, setCoverColor] = useState<string>(COVER_THEMES[0].value);
  const [flyerUrl, setFlyerUrl] = useState<string>('');
  const [flyerError, setFlyerError] = useState<string>('');
  const [volunteerEmailsInput, setVolunteerEmailsInput] = useState('');

  const loadEvents = useCallback(async () => {
    if (!user) {
      setEvents([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await listManagedEvents(user);
      setEvents(data);
    } catch (err) {
      console.error('Failed to load managed events:', err);
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (authLoading) return;
    let active = true;
    if (!user) {
      queueMicrotask(() => {
        if (!active) return;
        setEvents([]);
        setLoading(false);
      });
      return () => {
        active = false;
      };
    }
    listManagedEvents(user)
      .then((data) => {
        if (!active) return;
        setEvents(data);
      })
      .catch((err) => {
        console.error('Failed to load managed events:', err);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [authLoading, user]);

  const totalRegistered = events.reduce((sum, e) => sum + e.registeredCount, 0);
  const totalCheckedIn = events.reduce((sum, e) => sum + e.checkedInCount, 0);

  const openFreshModal = useCallback(() => {
    setClonedFromTitle(null);
    setTitle('');
    setCustomSlug('');
    setDescription('');
    setCategory('Workshop');
    setDate(getNextCloneDate(''));
    setStartTime('10:00');
    setEndTime('12:00');
    setVenue('');
    setDepartment('Computer Science');
    setCapacity(100);
    setCoverColor(COVER_THEMES[0].value);
    setFlyerUrl('');
    setFlyerError('');
    setVolunteerEmailsInput('');
    dialogRef.current?.showModal();
  }, []);

  const openCloneModal = useCallback(
    (evt: TranquiloEvent) => {
      if (!isDemoMode && !emailVerified) {
        alert('Please verify your email address before hosting an event.');
        return;
      }
      setClonedFromTitle(evt.title);
      setTitle(evt.title);
      setCustomSlug('');
      setDescription(evt.description);
      setCategory(evt.category);
      setDate(getNextCloneDate(evt.date));
      setStartTime(evt.startTime);
      setEndTime(evt.endTime);
      setVenue(evt.venue);
      setDepartment(evt.department);
      setCapacity(evt.capacity);
      setCoverColor(evt.coverColor);
      setFlyerUrl(evt.flyerUrl || '');
      setFlyerError('');
      setVolunteerEmailsInput('');
      dialogRef.current?.showModal();
    },
    [emailVerified, isDemoMode]
  );

  // Support /dashboard?clone=<eventId> links from the Manage Event page
  useEffect(() => {
    if (!cloneIdParam || loading || authLoading || !user) return;
    if (handledCloneRef.current === cloneIdParam) return;
    const target = events.find(
      (evt) =>
        evt.id === cloneIdParam && (user.uid === evt.organizerId || user.role === 'executive')
    );
    if (!target) return;
    handledCloneRef.current = cloneIdParam;
    queueMicrotask(() => {
      openCloneModal(target);
      window.history.replaceState(null, '', '/dashboard');
    });
  }, [authLoading, cloneIdParam, events, loading, openCloneModal, user]);

  const handleFlyerChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFlyerError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFlyerError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setFlyerError('Image is too large. Please pick a file under 8 MB.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.8);
      setFlyerUrl(compressed);
    } catch (err) {
      setFlyerError(err instanceof Error ? err.message : 'Could not process image.');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    if (!isDemoMode && !emailVerified) {
      alert('Please verify your email address before hosting an event.');
      return;
    }
    if (!flyerUrl) {
      setFlyerError('Please upload an event picture or flyer before publishing.');
      return;
    }
    setCreating(true);
    try {
      const volunteerEmails = volunteerEmailsInput
        .split(/[,\n]/)
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean);

      const createdEvent = await createEvent({
        title: title.trim(),
        customSlug: customSlug.trim() || undefined,
        description: description.trim(),
        category,
        date,
        startTime,
        endTime,
        venue: venue.trim(),
        department: department.trim() || 'Department',
        capacity: Math.max(1, Math.floor(Number(capacity) || 100)),
        coverColor,
        flyerUrl,
        status: 'published',
        organizerId: user.uid,
        organizerName: user.displayName,
        organizerEmail: user.email,
        volunteerEmails,
      });

      // Send invitation emails to any volunteers added during event creation
      if (volunteerEmails.length > 0) {
        const { getFirebaseAuth } = await import('@/lib/firebase');
        const idToken = await getFirebaseAuth()?.currentUser?.getIdToken();
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (idToken) headers.Authorization = `Bearer ${idToken}`;

        await Promise.allSettled(
          volunteerEmails.map((volEmail) =>
            fetch('/api/send-volunteer-invite', {
              method: 'POST',
              headers,
              body: JSON.stringify({
                volunteerEmail: volEmail,
                eventId: createdEvent.id,
                eventTitle: createdEvent.title,
                eventDate: formatEventDate(createdEvent.date),
                eventStartTime: formatTime(createdEvent.startTime),
                eventVenue: createdEvent.venue,
                inviterName: user.displayName,
                inviterEmail: user.email,
              }),
            })
          )
        );
      }

      setClonedFromTitle(null);
      setTitle('');
      setCustomSlug('');
      setDescription('');
      setVenue('');
      setFlyerUrl('');
      setFlyerError('');
      setVolunteerEmailsInput('');
      dialogRef.current?.close();
      await loadEvents();
    } catch (err) {
      console.error('Create event error:', err);
      alert('Failed to create event. Please try again.');
    } finally {
      setCreating(false);
    }
  };

  const handleDelete = async (evt: TranquiloEvent) => {
    if (!user || (user.uid !== evt.organizerId && user.role !== 'executive')) return;
    if (!window.confirm(`Delete "${evt.title}" and all its registrations?`)) return;
    await deleteEvent(evt.id);
    await loadEvents();
  };

  if (!authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-slate-200 bg-white p-10 shadow-sm">
          <ShieldCheck className="mx-auto h-12 w-12 text-teal-600" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Executive &amp; Volunteer Dashboard</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in as a department executive to host events, share registration links, and manage
            volunteer check-in access.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth"
              className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Sign in
            </Link>
            {isDemoMode && (
              <button
                type="button"
                onClick={() => signInAsDemo('executive')}
                className="rounded-xl border border-teal-200 bg-teal-50 px-5 py-2.5 text-sm font-semibold text-teal-800 hover:bg-teal-100"
              >
                Try Executive Preview
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">Event Dashboard</h1>
          <p className="mt-1 text-sm text-slate-600">
            Manage hosted events, copy shareable registration links, and grant volunteer check-in access.
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <button
            type="button"
            disabled={!isDemoMode && !emailVerified}
            onClick={openFreshModal}
            title={!isDemoMode && !emailVerified ? 'Verify your email address first to host events' : undefined}
            className="inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Host new event</span>
          </button>
          {!isDemoMode && !emailVerified && (
            <p className="text-xs font-medium text-amber-800">
              Verify your email above to host events.
            </p>
          )}
        </div>
      </div>

      {/* Stats */}
      <div className="mt-8 grid gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Hosted Events
          </p>
          <p className="mt-2 text-3xl font-bold text-slate-900">{events.length}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Registrations
          </p>
          <p className="mt-2 text-3xl font-bold text-teal-700">{totalRegistered}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Checked In
          </p>
          <p className="mt-2 text-3xl font-bold text-emerald-700">{totalCheckedIn}</p>
        </div>
      </div>

      {/* Event list */}
      <section className="mt-8 space-y-4">
        {loading ? (
          <div className="h-48 animate-pulse rounded-2xl border border-slate-200 bg-white" />
        ) : events.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center">
            <Calendar className="mx-auto h-10 w-10 text-slate-400" aria-hidden="true" />
            <h2 className="mt-3 text-lg font-semibold text-slate-900">No events hosted yet</h2>
            <p className="mt-1 text-sm text-slate-600">
              Create your first event to generate a shareable registration link and QR check-in desk.
            </p>
            <button
              type="button"
              disabled={!isDemoMode && !emailVerified}
              onClick={openFreshModal}
              title={!isDemoMode && !emailVerified ? 'Verify your email address first to host events' : undefined}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-60"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Host new event</span>
            </button>
          </div>
        ) : (
          events.map((evt) => {
            const pct =
              evt.registeredCount > 0
                ? Math.round((evt.checkedInCount / evt.registeredCount) * 100)
                : 0;
            const canManage = Boolean(
              user && (user.uid === evt.organizerId || user.role === 'executive')
            );
            return (
              <article
                key={evt.id}
                className="flex flex-col gap-5 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:flex-row lg:items-center lg:justify-between"
              >
                <div className="flex min-w-0 flex-1 items-start gap-4">
                  {evt.flyerUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={evt.flyerUrl}
                      alt={`${evt.title} flyer`}
                      className="hidden h-16 w-16 shrink-0 rounded-xl border border-slate-200 object-cover sm:block"
                    />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200">
                        {evt.category}
                      </span>
                      {!canManage && (
                        <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200">
                          Volunteer
                        </span>
                      )}
                      {evt.status !== 'published' && (
                        <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold capitalize text-amber-800 ring-1 ring-inset ring-amber-200">
                          {evt.status}
                        </span>
                      )}
                      <span className="text-xs text-slate-500">
                        {formatEventDate(evt.date)} · {formatTime(evt.startTime)} · {evt.venue}
                      </span>
                    </div>
                    <h2 className="mt-2 truncate text-xl font-bold text-slate-900">{evt.title}</h2>
                    <div className="mt-3 flex flex-wrap items-center gap-4 text-xs font-medium text-slate-600">
                      <span className="inline-flex items-center gap-1.5">
                        <Users className="h-4 w-4 text-teal-600" aria-hidden="true" />
                        {evt.registeredCount} / {evt.capacity} registered
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <QrCode className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                        {evt.checkedInCount} checked in ({pct}%)
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <ShareEventActions event={evt} compact />
                  <Link
                    href={`/e/${evt.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Public Page</span>
                  </Link>
                  <Link
                    href={`/checkin?eventId=${evt.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-teal-50 px-3.5 py-2 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200 hover:bg-teal-100"
                  >
                    <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Check-In</span>
                  </Link>
                  <Link
                    href={`/dashboard/events/${evt.id}`}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    {canManage ? (
                      <>
                        <Settings2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Manage</span>
                      </>
                    ) : (
                      <>
                        <Users className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Attendees</span>
                      </>
                    )}
                  </Link>
                  {canManage && (
                    <>
                      <button
                        type="button"
                        disabled={!isDemoMode && !emailVerified}
                        onClick={() => openCloneModal(evt)}
                        title={
                          !isDemoMode && !emailVerified
                            ? 'Verify your email address first to host events'
                            : `Host "${evt.title}" again`
                        }
                        aria-label={`Host ${evt.title} again`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-600 hover:border-teal-300 hover:bg-teal-50 hover:text-teal-700 disabled:cursor-not-allowed disabled:opacity-50"
                      >
                        <CopyPlus className="h-4 w-4" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleDelete(evt)}
                        aria-label={`Delete ${evt.title}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-xl border border-slate-200 text-slate-500 hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Native <dialog> Create Event Modal */}
      <dialog
        ref={dialogRef}
        onClose={() => setClonedFromTitle(null)}
        aria-labelledby="create-event-title"
        className="m-auto w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 id="create-event-title" className="text-xl font-bold text-slate-900">
            {clonedFromTitle ? 'Host again' : 'Host a new event'}
          </h2>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleCreate} className="max-h-[75dvh] space-y-4 overflow-y-auto p-6">
          {clonedFromTitle && (
            <div className="flex items-start gap-2.5 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-900">
              <CopyPlus className="mt-0.5 h-4 w-4 shrink-0 text-teal-700" aria-hidden="true" />
              <p>
                Copied details from <strong>{clonedFromTitle}</strong> (including flyer, venue, and
                description). Update the date, title, or custom link before publishing — volunteers
                are not copied automatically.
              </p>
            </div>
          )}
          <div>
            <label htmlFor="evt-title" className="block text-sm font-medium text-slate-700">
              Event title
            </label>
            <input
              id="evt-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Annual Tech Symposium 2027"
              className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
            />
          </div>

          <div>
            <label htmlFor="evt-slug" className="block text-sm font-medium text-slate-700">
              Custom link <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <div className="mt-1 flex items-center rounded-xl border border-slate-300 bg-white focus-within:border-teal-600 focus-within:ring-2 focus-within:ring-teal-600/20">
              <span className="select-none rounded-l-xl border-r border-slate-200 bg-slate-50 px-3 py-2.5 text-sm text-slate-500">
                /e/
              </span>
              <input
                id="evt-slug"
                type="text"
                value={customSlug}
                onChange={(e) => setCustomSlug(e.target.value)}
                placeholder={slugify(title) || 'annual-tech-symposium-2027'}
                maxLength={60}
                className="w-full rounded-r-xl border-0 bg-transparent px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
              />
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Preview:{' '}
              <span className="font-medium text-teal-700">
                /e/{slugify(customSlug.trim()) || slugify(title) || 'event'}
              </span>
              {' · '}A short number or code is added only if this link is already taken.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="evt-cat" className="block text-sm font-medium text-slate-700">
                Category
              </label>
              <select
                id="evt-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value as EventCategory)}
                className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              >
                {EVENT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="evt-dept" className="block text-sm font-medium text-slate-700">
                Department / Organizer
              </label>
              <input
                id="evt-dept"
                type="text"
                required
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <label htmlFor="evt-date" className="block text-sm font-medium text-slate-700">
                Date
              </label>
              <input
                id="evt-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="evt-start" className="block text-sm font-medium text-slate-700">
                Start time
              </label>
              <input
                id="evt-start"
                type="time"
                required
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="evt-end" className="block text-sm font-medium text-slate-700">
                End time
              </label>
              <input
                id="evt-end"
                type="time"
                required
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
            <div>
              <label htmlFor="evt-venue" className="block text-sm font-medium text-slate-700">
                Venue / Location
              </label>
              <input
                id="evt-venue"
                type="text"
                required
                value={venue}
                onChange={(e) => setVenue(e.target.value)}
                placeholder="e.g. Main Auditorium, Block A"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
            <div>
              <label htmlFor="evt-cap" className="block text-sm font-medium text-slate-700">
                Capacity
              </label>
              <input
                id="evt-cap"
                type="number"
                min={1}
                required
                value={capacity}
                onChange={(e) => setCapacity(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="evt-desc" className="block text-sm font-medium text-slate-700">
              Description
            </label>
            <textarea
              id="evt-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Share agenda highlights, what attendees should bring, or special instructions."
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="evt-volunteers" className="block text-sm font-medium text-slate-700">
              Volunteer check-in emails <span className="text-slate-400">(optional)</span>
            </label>
            <input
              id="evt-volunteers"
              type="text"
              value={volunteerEmailsInput}
              onChange={(e) => setVolunteerEmailsInput(e.target.value)}
              placeholder="volunteer1@department.edu, volunteer2@department.edu"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
            <p className="mt-1 text-xs text-slate-500">
              Separate multiple emails with commas. You can add or remove volunteers anytime.
            </p>
          </div>

          <div>
            <p className="mb-1.5 text-sm font-medium text-slate-700">
              Event picture or flyer <span className="text-rose-600">*</span>
            </p>
            {flyerUrl ? (
              <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={flyerUrl}
                  alt="Event flyer preview"
                  className="max-h-48 w-full object-cover"
                />
                <button
                  type="button"
                  onClick={() => setFlyerUrl('')}
                  className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-slate-900"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <label
                htmlFor="evt-flyer"
                className={`flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed px-4 py-6 text-center transition ${
                  flyerError
                    ? 'border-rose-400 bg-rose-50/60 hover:border-rose-500'
                    : 'border-slate-300 bg-slate-50 hover:border-teal-500 hover:bg-teal-50/40'
                }`}
              >
                <ImagePlus
                  className={`h-6 w-6 ${flyerError ? 'text-rose-600' : 'text-teal-600'}`}
                  aria-hidden="true"
                />
                <span className="text-xs font-semibold text-slate-800">
                  Click to upload an event flyer or cover photo (required)
                </span>
                <span className="text-[11px] text-slate-500">
                  PNG, JPG, or WebP · automatically resized for fast loading
                </span>
                <input
                  id="evt-flyer"
                  type="file"
                  accept="image/*"
                  aria-required="true"
                  aria-invalid={Boolean(flyerError)}
                  onChange={(e) => void handleFlyerChange(e)}
                  className="sr-only"
                />
              </label>
            )}
            {flyerError && (
              <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
                {flyerError}
              </p>
            )}
          </div>

          <div>
            <p className="mb-2 text-sm font-medium text-slate-700">
              Card color theme <span className="text-slate-400">(used for accent / legacy events)</span>
            </p>
            <div className="flex flex-wrap gap-2">
              {COVER_THEMES.map((theme) => (
                <button
                  key={theme.id}
                  type="button"
                  onClick={() => setCoverColor(theme.value)}
                  className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                    coverColor === theme.value
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className={`h-3 w-3 rounded-full bg-gradient-to-br ${theme.value}`} />
                  {theme.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
            >
              {creating ? 'Publishing...' : 'Publish Event'}
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
          <div className="h-96 animate-pulse rounded-3xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <DashboardContent />
    </Suspense>
  );
}
