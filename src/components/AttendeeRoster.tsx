'use client';

import React, { useMemo, useState, useSyncExternalStore } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  AlertCircle,
  Loader2,
  QrCode,
  RefreshCw,
  Search,
  Wifi,
  WifiOff,
  ArrowDownAZ,
  Clock,
  RotateCcw,
  GraduationCap,
  Trash2,
} from 'lucide-react';
import type { CheckInResult } from '@/lib/store';
import type { Registration } from '@/types';
import {
  filterAndSortRoster,
  getInitials,
  getLetterStats,
  getProgramStats,
  type RosterSortOrder,
  type RosterStatusFilter,
} from '@/lib/roster-filters';

interface AttendeeRosterProps {
  eventId: string;
  eventTitle: string;
  registrations: Registration[];
  isLive: boolean;
  refreshing: boolean;
  canRemove?: boolean;
  onRefresh: () => Promise<void>;
  onCheckIn: (reg: Registration) => Promise<CheckInResult>;
  onRemove?: (reg: Registration) => Promise<{ deleted: boolean; wasCheckedIn: boolean }>;
}

interface CheckInBanner {
  tone: 'success' | 'warning' | 'error';
  title: string;
  detail: string;
}

function subscribeOnlineStatus(callback: () => void) {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getOnlineSnapshot() {
  return typeof navigator === 'undefined' ? true : navigator.onLine;
}

export function AttendeeRoster({
  eventId,
  eventTitle,
  registrations,
  isLive,
  refreshing,
  canRemove = false,
  onRefresh,
  onCheckIn,
  onRemove,
}: AttendeeRosterProps) {
  const isOnline = useSyncExternalStore(subscribeOnlineStatus, getOnlineSnapshot, () => true);

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<RosterStatusFilter>('all');
  const [programKey, setProgramKey] = useState<string>('all');
  const [letterFilter, setLetterFilter] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<RosterSortOrder>('alpha');
  const [checkingInId, setCheckingInId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [banner, setBanner] = useState<CheckInBanner | null>(null);

  const totalCount = registrations.length;
  const checkedInCount = useMemo(
    () => registrations.filter((r) => r.checkedIn).length,
    [registrations]
  );
  const pendingCount = totalCount - checkedInCount;

  const programStats = useMemo(() => getProgramStats(registrations), [registrations]);

  // Letter counts reflect the current status/program/search slice (before applying letterFilter)
  const preLetterRegs = useMemo(
    () =>
      filterAndSortRoster(registrations, {
        search,
        status: statusFilter,
        programKey,
        letter: null,
        sort: sortOrder,
      }),
    [registrations, search, statusFilter, programKey, sortOrder]
  );

  const letterStats = useMemo(() => getLetterStats(preLetterRegs), [preLetterRegs]);

  const filteredRegs = useMemo(
    () =>
      filterAndSortRoster(registrations, {
        search,
        status: statusFilter,
        programKey,
        letter: letterFilter,
        sort: sortOrder,
      }),
    [registrations, search, statusFilter, programKey, letterFilter, sortOrder]
  );

  const hasActiveFilters =
    Boolean(search.trim()) ||
    statusFilter !== 'all' ||
    programKey !== 'all' ||
    letterFilter !== null;

  const clearFilters = () => {
    setSearch('');
    setStatusFilter('all');
    setProgramKey('all');
    setLetterFilter(null);
  };

  const handleCheckInClick = async (reg: Registration) => {
    if (reg.checkedIn || checkingInId || removingId) return;
    if (!isOnline) {
      setBanner({
        tone: 'error',
        title: 'You appear to be offline',
        detail: 'Reconnect to Wi-Fi or mobile data before checking attendees in.',
      });
      return;
    }

    setCheckingInId(reg.id);
    setBanner(null);
    try {
      const res = await onCheckIn(reg);
      if (res.status === 'success') {
        const remaining = Math.max(0, pendingCount - 1);
        const programTag = reg.program ? ` · ${reg.program}` : '';
        setBanner({
          tone: 'success',
          title: `${reg.attendeeName} checked in`,
          detail: `Welcome to ${eventTitle}${programTag} · ${remaining} waiting to arrive.`,
        });
      } else if (res.status === 'already_checked_in') {
        setBanner({
          tone: 'warning',
          title: 'Already checked in',
          detail: res.message,
        });
      } else {
        setBanner({
          tone: 'error',
          title: 'Could not complete check-in',
          detail: `${res.message} Refresh the list before retrying.`,
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        title: 'Check-in failed — do not admit yet',
        detail:
          err instanceof Error
            ? `${err.message} Check your connection and refresh the list before retrying.`
            : 'Network error while verifying ticket. Check the list before retrying.',
      });
    } finally {
      setCheckingInId(null);
    }
  };

  const handleRemoveClick = async (reg: Registration) => {
    if (!canRemove || !onRemove || checkingInId || removingId) return;
    if (!isOnline) {
      setBanner({
        tone: 'error',
        title: 'You appear to be offline',
        detail: 'Reconnect to Wi-Fi or mobile data before removing an attendee.',
      });
      return;
    }

    const msg = reg.checkedIn
      ? `Remove already checked-in attendee ${reg.attendeeName} (${reg.attendeeEmail})?\n\nBoth registered and checked-in counts will decrease by 1, and their QR ticket will stop working.`
      : `Remove ${reg.attendeeName} (${reg.attendeeEmail}) from this event?\n\nTheir seat will immediately open up and their QR ticket will stop working.`;
    if (!window.confirm(msg)) return;

    setRemovingId(reg.id);
    setBanner(null);
    try {
      const res = await onRemove(reg);
      if (res.deleted) {
        setBanner({
          tone: 'success',
          title: `${reg.attendeeName} removed`,
          detail: res.wasCheckedIn
            ? 'Seat freed and both registered and checked-in counts decremented by 1.'
            : 'Seat freed and registered count decremented by 1. Their old QR code is now invalid.',
        });
      } else {
        setBanner({
          tone: 'warning',
          title: 'Already removed',
          detail: `${reg.attendeeName} was no longer on the attendee list.`,
        });
      }
    } catch (err) {
      setBanner({
        tone: 'error',
        title: 'Could not remove attendee',
        detail:
          err instanceof Error
            ? err.message
            : 'Permission or network error while removing attendee.',
      });
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
      {/* Offline Warning Banner */}
      {!isOnline && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border-b border-amber-300 bg-amber-50 px-5 py-3 text-xs font-medium text-amber-950"
        >
          <WifiOff className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Offline detected.</strong> Pause check-ins until your connection returns. If an
            action was still pending, refresh the attendee list before retrying.
          </p>
        </div>
      )}

      {/* Top Controls Header */}
      <div className="space-y-4 border-b border-slate-200 bg-gradient-to-b from-slate-50/70 to-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-lg font-bold text-slate-900">Door Check-In</h2>
            {isLive && (
              <span
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset ${
                  isOnline
                    ? 'bg-emerald-50 text-emerald-700 ring-emerald-200'
                    : 'bg-amber-50 text-amber-800 ring-amber-200'
                }`}
              >
                {isOnline ? (
                  <>
                    <Wifi className="h-3 w-3" aria-hidden="true" />
                    <span>Live</span>
                  </>
                ) : (
                  <>
                    <WifiOff className="h-3 w-3" aria-hidden="true" />
                    <span>Offline</span>
                  </>
                )}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={refreshing}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
            <Link
              href={`/checkin?eventId=${eventId}`}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-800"
            >
              <QrCode className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Scan QR</span>
            </Link>
          </div>
        </div>

        {/* Inline Check-In Feedback Banner */}
        {banner && (
          <div
            role={banner.tone === 'error' ? 'alert' : 'status'}
            aria-live="polite"
            className={`flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-xs ${
              banner.tone === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-950'
                : banner.tone === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-950'
                  : 'border-rose-200 bg-rose-50 text-rose-950'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {banner.tone === 'success' ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertCircle
                  className={`mt-0.5 h-4 w-4 shrink-0 ${
                    banner.tone === 'warning' ? 'text-amber-600' : 'text-rose-600'
                  }`}
                  aria-hidden="true"
                />
              )}
              <div>
                <p className="font-bold">{banner.title}</p>
                <p className="mt-0.5 opacity-90">{banner.detail}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setBanner(null)}
              className="shrink-0 rounded-lg px-2 py-0.5 text-[11px] font-semibold opacity-70 hover:opacity-100"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Search + Sort */}
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center">
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
              aria-hidden="true"
            />
            <label htmlFor="attendee-search" className="sr-only">
              Search attendees
            </label>
            <input
              id="attendee-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, phone, program, or ticket code..."
              className="min-h-[42px] w-full rounded-xl border border-slate-300 bg-white py-2 pl-10 pr-3.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/15"
            />
          </div>

          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'alpha' ? 'newest' : 'alpha'))}
            aria-label={`Sort order: ${sortOrder === 'alpha' ? 'A to Z' : 'Newest first'}`}
            className="inline-flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
          >
            {sortOrder === 'alpha' ? (
              <>
                <ArrowDownAZ className="h-4 w-4 text-teal-700" aria-hidden="true" />
                <span>A–Z</span>
              </>
            ) : (
              <>
                <Clock className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <span>Newest</span>
              </>
            )}
          </button>
        </div>

        {/* Status Pills with Live Counts + Match Counter */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Check-in status filter">
            {(
              [
                { id: 'all', label: 'All', count: totalCount },
                { id: 'pending', label: 'Waiting', count: pendingCount },
                { id: 'checked_in', label: 'Checked in', count: checkedInCount },
              ] as const
            ).map((pill) => {
              const active = statusFilter === pill.id;
              return (
                <button
                  key={pill.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => {
                    setStatusFilter(pill.id);
                    setLetterFilter(null);
                  }}
                  className={`inline-flex min-h-[36px] items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? pill.id === 'checked_in'
                        ? 'bg-emerald-700 text-white shadow-sm'
                        : pill.id === 'pending'
                          ? 'bg-teal-700 text-white shadow-sm'
                          : 'bg-slate-900 text-white shadow-sm'
                      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span>{pill.label}</span>
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[11px] tabular-nums leading-none ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {pill.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2.5 text-xs text-slate-500">
            <span className="font-medium tabular-nums">
              Showing <strong className="text-slate-900">{filteredRegs.length}</strong> of{' '}
              {totalCount}
            </span>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 font-semibold text-teal-700 hover:bg-teal-50"
              >
                <RotateCcw className="h-3 w-3" aria-hidden="true" />
                <span>Reset</span>
              </button>
            )}
          </div>
        </div>

        {/* Smart Program / Cohort Breakdown Chips (Department-specific differentiator) */}
        {programStats.length >= 2 && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              <GraduationCap className="h-3.5 w-3.5 text-teal-600" aria-hidden="true" />
              <span>Filter by Class / Program</span>
            </div>
            <div className="flex gap-1.5 overflow-x-auto pb-1">
              <button
                type="button"
                aria-pressed={programKey === 'all'}
                onClick={() => {
                  setProgramKey('all');
                  setLetterFilter(null);
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                  programKey === 'all'
                    ? 'border-teal-700 bg-teal-50 text-teal-900'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                <span>All programs</span>
              </button>
              {programStats.map((stat) => {
                const active = programKey === stat.key;
                return (
                  <button
                    key={stat.key}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setProgramKey(active ? 'all' : stat.key);
                      setLetterFilter(null);
                    }}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
                      active
                        ? 'border-teal-700 bg-teal-700 text-white shadow-sm'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-teal-300 hover:bg-teal-50/40'
                    }`}
                  >
                    <span>{stat.label}</span>
                    <span
                      className={`tabular-nums text-[11px] ${
                        active ? 'text-teal-100' : 'text-slate-400'
                      }`}
                    >
                      {stat.checkedIn}/{stat.total}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Active-Only A-Z Quick-Jump Rail with Live Counts */}
        {letterStats.length > 1 && (
          <div className="space-y-1.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Quick jump by first letter
            </p>
            <div
              className="flex gap-1.5 overflow-x-auto pb-1 snap-x"
              role="group"
              aria-label="Filter attendees by first letter"
            >
              <button
                type="button"
                aria-pressed={letterFilter === null}
                onClick={() => setLetterFilter(null)}
                className={`inline-flex min-h-[38px] shrink-0 snap-start items-center justify-center rounded-xl px-3 text-xs font-bold transition ${
                  letterFilter === null
                    ? 'bg-teal-700 text-white shadow-sm'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                }`}
              >
                All
              </button>
              {letterStats.map((stat) => {
                const active = letterFilter === stat.letter;
                const allDone = stat.pending === 0;
                return (
                  <button
                    key={stat.letter}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setLetterFilter(active ? null : stat.letter)}
                    className={`relative inline-flex min-h-[38px] min-w-[44px] shrink-0 snap-start flex-col items-center justify-center rounded-xl px-2.5 py-1 transition ${
                      active
                        ? 'bg-teal-700 text-white shadow-sm'
                        : allDone
                          ? 'border border-emerald-200 bg-emerald-50/70 text-emerald-800 hover:bg-emerald-100/70'
                          : 'border border-slate-200 bg-white text-slate-800 hover:border-teal-400 hover:bg-teal-50/40'
                    }`}
                  >
                    <span className="text-xs font-bold leading-none">{stat.letter}</span>
                    <span
                      className={`mt-0.5 text-[10px] tabular-nums leading-none ${
                        active
                          ? 'text-teal-100'
                          : allDone
                            ? 'text-emerald-700'
                            : 'text-slate-400'
                      }`}
                    >
                      {stat.total}
                    </span>
                    {allDone && !active && (
                      <span
                        className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-500"
                        title="Everyone under this letter is checked in"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Attendee Results */}
      {filteredRegs.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-700">
            {totalCount === 0
              ? 'No registrations yet.'
              : 'No attendees match your current filters.'}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {totalCount === 0
              ? 'Share the registration link above to start receiving attendees.'
              : 'Try clearing the letter, program, or search filter.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear all filters</span>
            </button>
          )}
        </div>
      ) : (
        <>
          {/* Mobile Thumb-Friendly Card View */}
          <ul className="divide-y divide-slate-100 md:hidden">
            {filteredRegs.map((reg) => {
              const isBusy = checkingInId === reg.id;
              const isRemoving = removingId === reg.id;
              const anyBusy = checkingInId !== null || removingId !== null;
              return (
                <li
                  key={reg.id}
                  className={`space-y-3 p-4 transition-colors ${
                    reg.checkedIn ? 'bg-emerald-50/30' : 'bg-white'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <div
                      aria-hidden="true"
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-xs font-bold ${
                        reg.checkedIn
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
                      }`}
                    >
                      {reg.checkedIn ? (
                        <CheckCircle2 className="h-5 w-5" />
                      ) : (
                        getInitials(reg.attendeeName)
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <p className="truncate text-base font-bold text-slate-900">
                          {reg.attendeeName}
                        </p>
                        {reg.checkedIn && (
                          <span className="shrink-0 whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                            Arrived
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-slate-500">{reg.attendeeEmail}</p>
                      <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
                        {reg.program && (
                          <span className="rounded-md bg-teal-50 px-2 py-0.5 font-semibold text-teal-800">
                            {reg.program}
                          </span>
                        )}
                        <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono font-semibold text-slate-700">
                          {reg.ticketCode}
                        </span>
                        {reg.contact && <span className="text-slate-500">{reg.contact}</span>}
                      </div>
                    </div>
                  </div>

                  {reg.checkedIn ? (
                    <div className="flex items-center justify-between gap-2 pl-[52px]">
                      <p className="text-xs font-medium text-emerald-700">
                        Checked in
                        {reg.checkedInBy ? ` by ${reg.checkedInBy.split('@')[0]}` : ''}
                      </p>
                      {canRemove && onRemove && (
                        <button
                          type="button"
                          disabled={anyBusy || !isOnline}
                          onClick={() => void handleRemoveClick(reg)}
                          aria-label={`Remove ${reg.attendeeName}`}
                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {isRemoving ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>Remove</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={anyBusy || !isOnline}
                        onClick={() => void handleCheckInClick(reg)}
                        className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 active:scale-[0.99] disabled:opacity-60"
                      >
                        {isBusy ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                            <span>Checking in...</span>
                          </>
                        ) : (
                          <span>Check in</span>
                        )}
                      </button>
                      {canRemove && onRemove && (
                        <button
                          type="button"
                          disabled={anyBusy || !isOnline}
                          onClick={() => void handleRemoveClick(reg)}
                          aria-label={`Remove ${reg.attendeeName}`}
                          title={`Remove ${reg.attendeeName}`}
                          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-500 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                        >
                          {isRemoving ? (
                            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          )}
                        </button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {/* Desktop Table View */}
          <div className="table-wrapper hidden md:block">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="sticky top-0 bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Attendee</th>
                  <th className="px-5 py-3">Class / Program</th>
                  <th className="whitespace-nowrap px-5 py-3">Ticket Code</th>
                  <th className="whitespace-nowrap px-5 py-3">Status</th>
                  <th className="whitespace-nowrap px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredRegs.map((reg) => {
                  const isBusy = checkingInId === reg.id;
                  const isRemoving = removingId === reg.id;
                  const anyBusy = checkingInId !== null || removingId !== null;
                  return (
                    <tr
                      key={reg.id}
                      className={reg.checkedIn ? 'bg-emerald-50/25 hover:bg-emerald-50/40' : 'hover:bg-slate-50/70'}
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-3">
                          <div
                            aria-hidden="true"
                            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-xs font-bold ${
                              reg.checkedIn
                                ? 'bg-emerald-100 text-emerald-700'
                                : 'bg-teal-50 text-teal-800'
                            }`}
                          >
                            {reg.checkedIn ? (
                              <CheckCircle2 className="h-4 w-4" />
                            ) : (
                              getInitials(reg.attendeeName)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-slate-900">
                              {reg.attendeeName}
                            </p>
                            <p className="truncate text-xs text-slate-500">{reg.attendeeEmail}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <p className="text-xs font-semibold text-teal-800">
                          {reg.program || '—'}
                        </p>
                        <p className="whitespace-nowrap text-xs text-slate-500">
                          {reg.contact || '—'}
                        </p>
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 font-mono text-xs font-semibold text-slate-700">
                        {reg.ticketCode}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5">
                        {reg.checkedIn ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700 ring-1 ring-inset ring-emerald-200">
                            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                            Checked in
                          </span>
                        ) : (
                          <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-600">
                            Waiting
                          </span>
                        )}
                      </td>
                      <td className="whitespace-nowrap px-5 py-3.5 text-right">
                        <div className="inline-flex items-center justify-end gap-2">
                          {reg.checkedIn ? (
                            <span className="text-xs text-slate-400">
                              {reg.checkedInBy ? `by ${reg.checkedInBy.split('@')[0]}` : 'Done'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={anyBusy || !isOnline}
                              onClick={() => void handleCheckInClick(reg)}
                              className="inline-flex min-h-[36px] items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-teal-700 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-800 disabled:opacity-60"
                            >
                              {isBusy ? (
                                <>
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                                  <span>Checking in...</span>
                                </>
                              ) : (
                                <span>Check in</span>
                              )}
                            </button>
                          )}
                          {canRemove && onRemove && (
                            <button
                              type="button"
                              disabled={anyBusy || !isOnline}
                              onClick={() => void handleRemoveClick(reg)}
                              aria-label={`Remove ${reg.attendeeName}`}
                              title={`Remove ${reg.attendeeName}`}
                              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 text-slate-400 transition hover:border-rose-200 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                            >
                              {isRemoving ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {/* Subtle Bottom Reliability Hint */}
      <div className="border-t border-slate-100 bg-slate-50/60 px-5 py-2.5 text-[11px] text-slate-500">
        Stay online while checking guests in. If a check-in fails or stays pending, wait and refresh
        the list before admitting.
      </div>
    </section>
  );
}
