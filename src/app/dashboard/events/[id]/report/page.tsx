'use client';

import React, { useEffect, useMemo, useState, useSyncExternalStore, Suspense } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Printer, Download, ShieldAlert } from 'lucide-react';
import { useAuth } from '@/components/AuthProvider';
import { isFirebaseConfigured } from '@/lib/firebase';
import { getEventById, listRegistrationsForEvent } from '@/lib/store';
import { buildTurnoutReport } from '@/lib/turnout-report';
import { exportAttendeesCsv, formatEventDate, formatTime } from '@/lib/utils';
import type { Registration, TranquiloEvent } from '@/types';

type SheetFilter = 'all' | 'checked_in' | 'absent';

const emptySubscribe = () => () => {};
const getReportTimestamp = () =>
  new Date().toLocaleString('en-US', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
const getServerTimestamp = () => '';

function formatCheckInTime(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function EventReportContent() {
  const params = useParams<{ id: string }>();
  const eventId = params?.id;
  const { user, loading: authLoading } = useAuth();

  const [event, setEvent] = useState<TranquiloEvent | null>(null);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [includeSheet, setIncludeSheet] = useState(true);
  const [sheetFilter, setSheetFilter] = useState<SheetFilter>('all');

  const generatedAt = useSyncExternalStore(
    emptySubscribe,
    getReportTimestamp,
    getServerTimestamp
  );

  useEffect(() => {
    if (!eventId || authLoading) return;
    if (isFirebaseConfigured && !user) return;
    let active = true;

    Promise.all([getEventById(eventId), listRegistrationsForEvent(eventId)])
      .then(([evt, regs]) => {
        if (!active) return;
        setEvent(evt);
        setRegistrations(regs);
        setLoadError('');
      })
      .catch((err) => {
        if (!active) return;
        console.error('Report load error:', err);
        setLoadError(err instanceof Error ? err.message : 'Unable to load event report.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [eventId, authLoading, user]);

  const report = useMemo(
    () => buildTurnoutReport(registrations, event?.capacity ?? 0),
    [registrations, event?.capacity]
  );

  const isOwnerOrExec = Boolean(
    user && event && (user.uid === event.organizerId || user.role === 'executive')
  );

  const sheetRows =
    sheetFilter === 'checked_in'
      ? report.sortedCheckedIn
      : sheetFilter === 'absent'
        ? report.sortedAbsent
        : report.sortedAll;

  if (isFirebaseConfigured && !authLoading && !user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Sign in required</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in with your organizer or executive account to view this attendance report.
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
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-[540px] animate-pulse rounded-3xl border border-slate-200 bg-white" />
      </div>
    );
  }

  if (!event) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">
          {loadError ? 'Unable to load report' : 'Event not found'}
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

  if (isFirebaseConfigured && !isOwnerOrExec) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <ShieldAlert className="mx-auto h-10 w-10 text-indigo-600" aria-hidden="true" />
        <h1 className="mt-3 text-2xl font-bold text-slate-900">Organizer access required</h1>
        <p className="mt-2 text-sm text-slate-600">
          Printable attendance reports are reserved for the event host and department executives.
        </p>
        <Link
          href={`/dashboard/events/${event.id}`}
          className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Back to event
        </Link>
      </div>
    );
  }

  const sheetTitle =
    sheetFilter === 'checked_in'
      ? 'Checked-In Attendees'
      : sheetFilter === 'absent'
        ? 'Absent / Not Checked In'
        : 'Full Attendance Sheet';

  return (
    <div className="mx-auto max-w-4xl px-4 py-8 print:max-w-none print:px-0 print:py-0 sm:px-6">
      {/* Screen-only toolbar */}
      <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href={`/dashboard/events/${event.id}`}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-600 hover:text-teal-700"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          <span>Back to manage event</span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={includeSheet}
              onChange={(e) => setIncludeSheet(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>Include attendee sheet</span>
          </label>
          <button
            type="button"
            onClick={() => exportAttendeesCsv(event.title, registrations)}
            disabled={registrations.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>CSV</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Print / Save PDF</span>
          </button>
        </div>
      </div>

      {/* Printable Report Sheet */}
      <article className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none sm:p-10">
        {/* Header */}
        <div className="flex flex-col gap-4 border-b border-slate-200 pb-6 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-icon.png"
              alt="Tranquilo"
              className="h-11 w-11 shrink-0 rounded-xl border border-slate-200 bg-white p-1"
            />
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">
                {event.department} · Turnout Report
              </p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900 sm:text-3xl">{event.title}</h1>
              <p className="mt-1.5 text-sm text-slate-600">
                {formatEventDate(event.date)} · {formatTime(event.startTime)} –{' '}
                {formatTime(event.endTime)} · {event.venue}
              </p>
            </div>
          </div>
          <div className="text-xs text-slate-500 sm:text-right">
            <p className="font-semibold text-slate-700">{event.category}</p>
            <p className="mt-0.5">Hosted by {event.organizerName}</p>
            {generatedAt && <p className="mt-1 text-[11px]">Generated {generatedAt}</p>}
          </div>
        </div>

        {/* KPI Cards */}
        <section className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-2xl border border-slate-200 bg-slate-50 p-4 print:bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Registered
            </p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{report.total}</p>
            <p className="mt-0.5 text-[11px] text-slate-500">
              {report.capacityFillRate}% of {report.capacity} cap
            </p>
          </div>
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4 print:bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Checked In
            </p>
            <p className="mt-1 text-2xl font-bold text-emerald-800">{report.checkedIn}</p>
            <p className="mt-0.5 text-[11px] text-emerald-700/80">Present at venue</p>
          </div>
          <div className="rounded-2xl border border-amber-200 bg-amber-50/60 p-4 print:bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-800">
              Absent
            </p>
            <p className="mt-1 text-2xl font-bold text-amber-900">{report.absent}</p>
            <p className="mt-0.5 text-[11px] text-amber-800/80">Not checked in</p>
          </div>
          <div className="rounded-2xl border border-teal-200 bg-teal-50/70 p-4 print:bg-white">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-teal-800">
              Turnout Rate
            </p>
            <p className="mt-1 text-2xl font-bold text-teal-900">{report.turnoutRate}%</p>
            <p className="mt-0.5 text-[11px] text-teal-800/80">Of registered guests</p>
          </div>
        </section>

        {/* Class / Program Breakdown */}
        <section className="mt-8 break-inside-avoid">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">
            Turnout by Class / Program
          </h2>
          {report.programs.length === 0 ? (
            <p className="mt-3 rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
              No registrations recorded for this event yet.
            </p>
          ) : (
            <div className="mt-3 overflow-hidden rounded-2xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-[11px] font-semibold uppercase tracking-wider text-slate-600 print:table-header-group">
                  <tr>
                    <th className="px-4 py-2.5">Class / Program</th>
                    <th className="px-3 py-2.5 text-right">Registered</th>
                    <th className="px-3 py-2.5 text-right">Checked In</th>
                    <th className="px-3 py-2.5 text-right">Absent</th>
                    <th className="px-4 py-2.5 text-right">Turnout</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {report.programs.map((row) => (
                    <tr key={row.key} className="break-inside-avoid">
                      <td className="px-4 py-2.5 font-medium text-slate-900">{row.label}</td>
                      <td className="px-3 py-2.5 text-right text-slate-700">{row.total}</td>
                      <td className="px-3 py-2.5 text-right font-semibold text-emerald-700">
                        {row.checkedIn}
                      </td>
                      <td className="px-3 py-2.5 text-right text-slate-600">{row.absent}</td>
                      <td className="px-4 py-2.5 text-right">
                        <span className="inline-flex items-center gap-2">
                          <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 sm:inline-block print:inline-block">
                            <span
                              className="block h-full rounded-full bg-teal-600"
                              style={{ width: `${row.turnoutRate}%` }}
                            />
                          </span>
                          <span className="w-9 font-semibold text-slate-800">{row.turnoutRate}%</span>
                        </span>
                      </td>
                    </tr>
                  ))}
                  <tr className="bg-slate-50 font-bold text-slate-900">
                    <td className="px-4 py-2.5">Total</td>
                    <td className="px-3 py-2.5 text-right">{report.total}</td>
                    <td className="px-3 py-2.5 text-right text-emerald-800">{report.checkedIn}</td>
                    <td className="px-3 py-2.5 text-right">{report.absent}</td>
                    <td className="px-4 py-2.5 text-right text-teal-800">{report.turnoutRate}%</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Attendance Sheet */}
        {includeSheet && (
          <section className="mt-8">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-sm font-bold uppercase tracking-wider text-slate-800">
                {sheetTitle} ({sheetRows.length})
              </h2>
              <div className="no-print inline-flex rounded-xl bg-slate-100 p-0.5 text-[11px] font-semibold">
                {(
                  [
                    { value: 'all', label: `All (${report.total})` },
                    { value: 'checked_in', label: `Checked in (${report.checkedIn})` },
                    { value: 'absent', label: `Absent (${report.absent})` },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => setSheetFilter(opt.value)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      sheetFilter === opt.value
                        ? 'bg-white text-teal-800 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {sheetRows.length === 0 ? (
              <p className="mt-3 rounded-xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
                No attendees match this filter.
              </p>
            ) : (
              <div className="mt-3 overflow-x-auto rounded-2xl border border-slate-200 print:overflow-visible">
                <table className="w-full text-left text-[11px]">
                  <thead className="bg-slate-50 font-semibold uppercase tracking-wider text-slate-600 print:table-header-group">
                    <tr>
                      <th className="px-3 py-2">#</th>
                      <th className="px-3 py-2">Name</th>
                      <th className="px-3 py-2">Class / Program</th>
                      <th className="px-3 py-2">Contact</th>
                      <th className="px-3 py-2">Email</th>
                      <th className="px-3 py-2 text-right">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {sheetRows.map((reg, index) => (
                      <tr key={reg.id} className="break-inside-avoid">
                        <td className="px-3 py-2 text-slate-400">{index + 1}</td>
                        <td className="px-3 py-2 font-semibold text-slate-900">
                          {reg.attendeeName}
                        </td>
                        <td className="px-3 py-2 text-slate-700">{reg.program || '—'}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-slate-700">
                          {reg.contact || '—'}
                        </td>
                        <td className="px-3 py-2 text-slate-600">{reg.attendeeEmail}</td>
                        <td className="whitespace-nowrap px-3 py-2 text-right">
                          {reg.checkedIn ? (
                            <span className="font-semibold text-emerald-700">
                              In ({formatCheckInTime(reg.checkedInAt)})
                            </span>
                          ) : (
                            <span className="text-slate-500">Absent</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}

        {/* Print Signature Block */}
        <div className="mt-10 grid break-inside-avoid gap-8 border-t border-slate-200 pt-6 text-xs text-slate-600 sm:grid-cols-2">
          <div>
            <p className="font-semibold text-slate-800">Prepared by (Event Host / Organizer)</p>
            <div className="mt-8 border-b border-slate-300" />
            <p className="mt-1 text-[11px] text-slate-500">Name, signature &amp; date</p>
          </div>
          <div>
            <p className="font-semibold text-slate-800">Verified by (Department Executive)</p>
            <div className="mt-8 border-b border-slate-300" />
            <p className="mt-1 text-[11px] text-slate-500">Name, signature &amp; date</p>
          </div>
        </div>
      </article>
    </div>
  );
}

export default function EventReportPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-4xl px-4 py-10">
          <div className="h-[540px] animate-pulse rounded-3xl border border-slate-200 bg-white" />
        </div>
      }
    >
      <EventReportContent />
    </Suspense>
  );
}
