'use client';

import React, { useEffect, useRef, useState, useCallback, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertTriangle,
  XCircle,
  QrCode,
  ShieldCheck,
  UserCheck,
  Zap,
  Eye,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { QRScanner } from '@/components/QRScanner';
import { isFirebaseConfigured } from '@/lib/firebase';
import {
  getScanFeedbackKind,
  playScanFeedback,
  summarizeCheckInProgress,
  unlockScanAudio,
} from '@/lib/scan-feedback';
import {
  checkInByTicketCode,
  listManagedEvents,
  listPublishedEvents,
  lookupTicketByCode,
  subscribeToEvent,
  type CheckInResult,
} from '@/lib/store';
import type { Registration, TranquiloEvent } from '@/types';

const SOUND_PREF_KEY = 'tranquilo_checkin_sound';

function CheckInContent() {
  const searchParams = useSearchParams();
  const initialEventId = searchParams.get('eventId') || '';
  const { user, isDemoMode, signInAsDemo } = useAuth();

  const [events, setEvents] = useState<TranquiloEvent[]>([]);
  const [selectedEventId, setSelectedEventId] = useState<string>(initialEventId);
  const [lastResult, setLastResult] = useState<CheckInResult | null>(null);
  const [pendingReview, setPendingReview] = useState<Registration | null>(null);
  const [reviewFirst, setReviewFirst] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [history, setHistory] = useState<Array<CheckInResult & { time: string }>>([]);
  const [processing, setProcessing] = useState(false);
  const processingRef = useRef(false);

  const loadEventsList = useCallback(async () => {
    try {
      const list = user
        ? await listManagedEvents(user)
        : isDemoMode
          ? await listPublishedEvents()
          : [];
      setEvents(list);
      setSelectedEventId((prev) => (prev || list.length === 0 ? prev : list[0].id));
    } catch (err) {
      console.error('Failed to load events for check-in:', err);
    }
  }, [user, isDemoMode]);

  useEffect(() => {
    let active = true;
    const loader = user
      ? listManagedEvents(user)
      : isDemoMode
        ? listPublishedEvents()
        : Promise.resolve([]);
    loader
      .then((list) => {
        if (!active) return;
        setEvents(list);
        setSelectedEventId((prev) => (prev || list.length === 0 ? prev : list[0].id));
      })
      .catch((err) => {
        if (!active) return;
        console.error('Failed to load events for check-in:', err);
      });
    return () => {
      active = false;
    };
  }, [user, isDemoMode]);

  // Restore saved sound preference after mount without SSR hydration mismatch
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = window.localStorage.getItem(SOUND_PREF_KEY);
        if (stored === 'off') setSoundEnabled(false);
      } catch {
        // Ignore storage errors
      }
    });
  }, []);

  // Live check-in counter across multiple volunteers/devices scanning the same event
  useEffect(() => {
    if (!isFirebaseConfigured || !selectedEventId || (!user && !isDemoMode)) return;
    const unsub = subscribeToEvent(
      selectedEventId,
      (updated) => {
        if (!updated) return;
        setEvents((prev) =>
          prev.some((e) => e.id === updated.id)
            ? prev.map((e) => (e.id === updated.id ? updated : e))
            : [...prev, updated]
        );
      },
      (err) => {
        console.warn('Live event counter notice:', err);
      }
    );
    return () => unsub();
  }, [selectedEventId, user, isDemoMode]);

  const toggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) unlockScanAudio();
      try {
        window.localStorage.setItem(SOUND_PREF_KEY, next ? 'on' : 'off');
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const recordHistory = useCallback((result: CheckInResult) => {
    const nowStr = new Date().toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    setHistory((prev) => {
      const last = prev[0];
      const sameCode =
        last?.registration?.ticketCode &&
        result.registration?.ticketCode &&
        last.registration.ticketCode === result.registration.ticketCode;
      // Don't spam Recent Scans with back-to-back duplicate entries for the same ticket
      if (sameCode && (result.status === 'already_checked_in' || last.status === result.status)) {
        return prev;
      }
      return [{ ...result, time: nowStr }, ...prev.slice(0, 9)];
    });
  }, []);

  const commitCheckIn = useCallback(
    async (rawCode: string) => {
      const result = await checkInByTicketCode({
        rawCode,
        checkedInBy: user?.email || 'volunteer@department.edu',
        checkedInByUid: user?.uid,
        expectedEventId: selectedEventId || undefined,
        allowedEventIds: events.map((e) => e.id),
      });
      setLastResult(result);
      setPendingReview(null);
      recordHistory(result);
      playScanFeedback(getScanFeedbackKind(result.status), { soundEnabled });
      if (result.status === 'success' && (!isFirebaseConfigured || !selectedEventId)) {
        void loadEventsList();
      }
    },
    [events, loadEventsList, recordHistory, selectedEventId, soundEnabled, user]
  );

  const handleScan = useCallback(
    async (rawCode: string) => {
      if (processingRef.current || pendingReview) return;
      unlockScanAudio();
      processingRef.current = true;
      setProcessing(true);
      try {
        if (reviewFirst) {
          const lookup = await lookupTicketByCode({
            rawCode,
            expectedEventId: selectedEventId || undefined,
            allowedEventIds: events.map((e) => e.id),
          });
          if (lookup.status === 'ready' && lookup.registration) {
            setPendingReview(lookup.registration);
            setLastResult(null);
            playScanFeedback('success', { soundEnabled });
            return;
          }
          const result: CheckInResult = {
            status: lookup.status === 'ready' ? 'not_found' : lookup.status,
            message: lookup.message,
            ...(lookup.registration ? { registration: lookup.registration } : {}),
          };
          setPendingReview(null);
          setLastResult(result);
          recordHistory(result);
          playScanFeedback(getScanFeedbackKind(result.status), { soundEnabled });
          return;
        }
        await commitCheckIn(rawCode);
      } catch (err) {
        setPendingReview(null);
        setLastResult({
          status: 'not_found',
          message: err instanceof Error ? err.message : 'Check-in failed. Please try again.',
        });
        playScanFeedback('error', { soundEnabled });
      } finally {
        processingRef.current = false;
        setProcessing(false);
      }
    },
    [commitCheckIn, events, pendingReview, recordHistory, reviewFirst, selectedEventId, soundEnabled]
  );

  const handleConfirmReview = async () => {
    if (!pendingReview || processingRef.current) return;
    unlockScanAudio();
    processingRef.current = true;
    setProcessing(true);
    try {
      await commitCheckIn(pendingReview.ticketCode);
    } catch (err) {
      setPendingReview(null);
      setLastResult({
        status: 'not_found',
        message: err instanceof Error ? err.message : 'Check-in failed. Please try again.',
      });
      playScanFeedback('error', { soundEnabled });
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  };

  if (!user && !isDemoMode) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <div className="rounded-3xl border border-slate-200 bg-white p-10 shadow-sm">
          <ShieldCheck className="mx-auto h-12 w-12 text-teal-600" aria-hidden="true" />
          <h1 className="mt-4 text-2xl font-bold text-slate-900">Volunteer Check-In Desk</h1>
          <p className="mt-2 text-sm text-slate-600">
            Sign in with your executive or volunteer account to scan attendee QR code tickets.
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <Link
              href="/auth"
              className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
            >
              Sign in
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const selectedEvent = events.find((e) => e.id === selectedEventId) ?? null;
  const progress = summarizeCheckInProgress(events, selectedEventId);
  const isVolunteerForEvent = (evt: TranquiloEvent) =>
    Boolean(user && user.role !== 'executive' && evt.organizerId !== user.uid);
  const showVolunteerBadge = Boolean(
    user &&
      (selectedEvent
        ? isVolunteerForEvent(selectedEvent)
        : events.length > 0 && events.every((e) => isVolunteerForEvent(e)))
  );

  return (
    <div className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200">
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Live Check-In Desk</span>
            </div>
            {showVolunteerBadge && (
              <span className="inline-flex items-center rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200">
                Volunteer Mode
              </span>
            )}
          </div>
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
            Scan Attendee Tickets
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Point the camera at any Tranquilo QR ticket or enter the ticket code manually.
          </p>
        </div>

        <div className="w-full sm:w-72">
          <label htmlFor="checkin-event" className="block text-xs font-semibold text-slate-600">
            Active Event
          </label>
          <select
            id="checkin-event"
            value={selectedEventId}
            onChange={(e) => {
              setSelectedEventId(e.target.value);
              setPendingReview(null);
            }}
            className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm font-medium text-slate-900 focus:border-teal-600 focus:outline-none"
          >
            <option value="">All events (any ticket)</option>
            {events.map((evt) => (
              <option key={evt.id} value={evt.id}>
                {evt.title}
                {isVolunteerForEvent(evt) ? ' (Volunteer)' : ''}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Live Check-In Progress Counter */}
      {events.length > 0 && (
        <div
          aria-live="polite"
          className="mt-5 rounded-2xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              {isFirebaseConfigured && selectedEventId && (
                <span
                  className="h-2 w-2 animate-pulse rounded-full bg-emerald-500"
                  aria-hidden="true"
                />
              )}
              <span className="font-semibold text-slate-900">
                {progress.checkedIn} / {progress.registered} checked in
              </span>
              <span className="text-slate-500">
                · {progress.remaining} waiting
              </span>
            </div>
            <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-[11px] font-bold text-teal-800 ring-1 ring-inset ring-teal-200">
              {progress.percentage}%
            </span>
          </div>
          <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-gradient-to-r from-teal-500 to-emerald-500 transition-all duration-300"
              style={{ width: `${progress.percentage}%` }}
            />
          </div>
        </div>
      )}

      {/* Scan Mode & Sound Toggle */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
        <div>
          <p className="text-xs font-semibold text-slate-900">Check-in mode</p>
          <p className="text-[11px] text-slate-500">
            {reviewFirst
              ? 'Pause after each scan so you can verify attendee details before confirming.'
              : 'Automatically check attendees in immediately when their ticket is scanned.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            aria-pressed={soundEnabled}
            onClick={toggleSound}
            title={soundEnabled ? 'Mute scan sounds' : 'Enable scan sounds'}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              soundEnabled
                ? 'border-teal-200 bg-teal-50 text-teal-800 hover:bg-teal-100'
                : 'border-slate-200 bg-slate-50 text-slate-500 hover:bg-slate-100'
            }`}
          >
            {soundEnabled ? (
              <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span>{soundEnabled ? 'Sound On' : 'Muted'}</span>
          </button>

          <div
            role="group"
            aria-label="Check-in scan mode"
            className="inline-flex rounded-xl bg-slate-100 p-1"
          >
            <button
              type="button"
              aria-pressed={!reviewFirst}
              onClick={() => {
                setReviewFirst(false);
                setPendingReview(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                !reviewFirst
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Zap className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Instant</span>
            </button>
            <button
              type="button"
              aria-pressed={reviewFirst}
              onClick={() => {
                setReviewFirst(true);
                setPendingReview(null);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                reviewFirst
                  ? 'bg-white text-teal-800 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Review First</span>
            </button>
          </div>
        </div>
      </div>

      {!user && isDemoMode && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-teal-200 bg-teal-50 px-4 py-3 text-xs text-teal-900">
          <span>
            Try scanning one of the sample codes: <strong className="font-mono">TRQ-5N7R-4W2Q</strong> or{' '}
            <strong className="font-mono">TRQ-9H3J-7C6V</strong>.
          </span>
          <button
            type="button"
            onClick={() => signInAsDemo('volunteer')}
            className="rounded-lg bg-teal-700 px-3 py-1.5 font-semibold text-white hover:bg-teal-800"
          >
            Sign in as Volunteer
          </button>
        </div>
      )}

      <div className="mt-6 grid gap-8 lg:grid-cols-[1.2fr_0.9fr]">
        <QRScanner
          onScan={(code) => void handleScan(code)}
          paused={processing || Boolean(pendingReview)}
          submitLabel={reviewFirst ? 'Look Up Ticket' : 'Check In'}
        />

        <div className="space-y-5">
          {/* Live Result or Review Confirmation Card */}
          <div
            role="status"
            aria-live="polite"
            className={`rounded-2xl border p-5 shadow-sm transition ${
              pendingReview
                ? 'border-teal-300 bg-teal-50 text-teal-950'
                : !lastResult
                  ? 'border-slate-200 bg-white text-slate-600'
                  : lastResult.status === 'success'
                    ? 'border-emerald-300 bg-emerald-50 text-emerald-950'
                    : lastResult.status === 'already_checked_in'
                      ? 'border-amber-300 bg-amber-50 text-amber-950'
                      : 'border-rose-300 bg-rose-50 text-rose-950'
            }`}
          >
            {pendingReview ? (
              <div>
                <div className="flex items-center gap-2 text-teal-800">
                  <UserCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
                  <p className="text-sm font-bold uppercase tracking-wide">
                    Review Ticket Before Check-In
                  </p>
                </div>
                <div className="mt-3 rounded-xl border border-teal-200 bg-white p-4 text-sm text-slate-800">
                  <p className="text-lg font-bold text-slate-900">{pendingReview.attendeeName}</p>
                  {pendingReview.program && (
                    <p className="mt-1 inline-flex rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800 ring-1 ring-inset ring-teal-200">
                      {pendingReview.program}
                    </p>
                  )}
                  <p className="mt-2 text-xs text-slate-600">{pendingReview.attendeeEmail}</p>
                  {pendingReview.contact && (
                    <p className="mt-0.5 text-xs text-slate-600">{pendingReview.contact}</p>
                  )}
                  <p className="mt-2 font-mono text-xs font-semibold text-teal-800">
                    {pendingReview.ticketCode}
                    <span className="font-sans font-normal text-slate-500">
                      {' · '}
                      {pendingReview.eventTitle}
                    </span>
                  </p>
                </div>
                <div className="mt-4 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => void handleConfirmReview()}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-60"
                  >
                    <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                    <span>{processing ? 'Checking in...' : 'Confirm Check-In'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={processing}
                    onClick={() => setPendingReview(null)}
                    className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : !lastResult ? (
              <div className="py-6 text-center">
                <QrCode className="mx-auto h-9 w-9 text-slate-400" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-800">Ready to scan</p>
                <p className="mt-1 text-xs text-slate-500">
                  {reviewFirst
                    ? 'Scanned tickets will pause here for review before check-in.'
                    : 'Scan results will appear instantly here.'}
                </p>
              </div>
            ) : (
              <div className="flex items-start gap-3">
                {lastResult.status === 'success' ? (
                  <CheckCircle2 className="mt-0.5 h-7 w-7 shrink-0 text-emerald-600" aria-hidden="true" />
                ) : lastResult.status === 'already_checked_in' ? (
                  <AlertTriangle className="mt-0.5 h-7 w-7 shrink-0 text-amber-600" aria-hidden="true" />
                ) : (
                  <XCircle className="mt-0.5 h-7 w-7 shrink-0 text-rose-600" aria-hidden="true" />
                )}
                <div className="min-w-0">
                  <p className="text-base font-bold">
                    {lastResult.status === 'success'
                      ? 'Checked In!'
                      : lastResult.status === 'already_checked_in'
                        ? 'Already Checked In'
                        : lastResult.status === 'wrong_event'
                          ? 'Wrong Event'
                          : 'Invalid Ticket'}
                  </p>
                  <p className="mt-1 text-sm">{lastResult.message}</p>
                  {lastResult.registration && (
                    <div className="mt-3 rounded-xl bg-white/70 px-3 py-2 text-xs text-slate-800">
                      <p className="font-semibold">{lastResult.registration.attendeeName}</p>
                      <p>{lastResult.registration.attendeeEmail}</p>
                      <p className="mt-0.5 font-mono text-[11px] text-slate-600">
                        {lastResult.registration.ticketCode} · {lastResult.registration.eventTitle}
                      </p>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Recent Scans */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-sm font-bold text-slate-900">Recent Scans</h2>
            {history.length === 0 ? (
              <p className="mt-3 text-xs text-slate-500">No scans recorded in this session yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.map((item, idx) => (
                  <li
                    key={`${item.time}-${idx}`}
                    className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">
                        {item.registration?.attendeeName || 'Unknown ticket'}
                      </p>
                      <p className="truncate text-[11px] text-slate-500">{item.message}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                        item.status === 'success'
                          ? 'bg-emerald-100 text-emerald-800'
                          : item.status === 'already_checked_in'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-rose-100 text-rose-800'
                      }`}
                    >
                      {item.time}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function CheckInPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12">
          <div className="h-96 animate-pulse rounded-3xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <CheckInContent />
    </Suspense>
  );
}
