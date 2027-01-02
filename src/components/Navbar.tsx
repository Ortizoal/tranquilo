'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarCheck2,
  LayoutDashboard,
  QrCode,
  Ticket,
  X,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { getUserEventAccess, type UserEventAccess } from '@/lib/store';
import type { UserProfile } from '@/types';

interface NavLinkItem {
  href: string;
  label: string;
  mobileLabel: string;
  icon: typeof CalendarCheck2;
  group: 'attendee' | 'ops';
}

const navAccessInflight = new Map<string, { at: number; promise: Promise<UserEventAccess> }>();

function fetchSharedNavAccess(user: UserProfile, emailVerified: boolean): Promise<UserEventAccess> {
  const key = `${user.uid}:${emailVerified}`;
  const now = Date.now();
  const cached = navAccessInflight.get(key);
  if (cached && now - cached.at < 5_000) {
    return cached.promise;
  }
  const promise = getUserEventAccess(user, emailVerified);
  navAccessInflight.set(key, { at: now, promise });
  promise.catch(() => {
    if (navAccessInflight.get(key)?.promise === promise) {
      navAccessInflight.delete(key);
    }
  });
  return promise;
}

function useNavAccess(user: UserProfile | null, emailVerified: boolean) {
  const [accessState, setAccessState] = useState<{ uid: string; access: UserEventAccess } | null>(
    null
  );

  useEffect(() => {
    if (!user || user.role === 'executive') return;
    let active = true;
    fetchSharedNavAccess(user, emailVerified)
      .then((access) => {
        if (active) setAccessState({ uid: user.uid, access });
      })
      .catch(() => {
        // Keep base account role label on error
      });
    return () => {
      active = false;
    };
  }, [user, emailVerified]);

  const access = user && accessState?.uid === user.uid ? accessState.access : null;
  const isVolunteerOnly = Boolean(
    user && user.role !== 'executive' && access?.isVolunteer && !access.ownsEvent
  );
  const canCheckIn = Boolean(
    user &&
      (user.role === 'executive' ||
        user.role === 'volunteer' ||
        access?.ownsEvent ||
        access?.isVolunteer)
  );
  const roleLabel = !user
    ? ''
    : user.role === 'executive'
      ? 'Executive'
      : access?.ownsEvent && access.isVolunteer
        ? 'Host · Volunteer'
        : access?.isVolunteer
          ? 'Volunteer'
          : access?.ownsEvent
            ? 'Host'
            : user.role === 'volunteer'
              ? 'Volunteer'
              : 'Attendee';
  const isVolunteerBadge =
    roleLabel === 'Volunteer' || roleLabel === 'Host · Volunteer';

  return { access, isVolunteerOnly, canCheckIn, roleLabel, isVolunteerBadge };
}

function buildNavLinks(
  user: UserProfile | null,
  isSharePage: boolean,
  canCheckIn: boolean,
  isVolunteerOnly: boolean
): NavLinkItem[] {
  const links: NavLinkItem[] = [];
  if (!isSharePage || Boolean(user)) {
    links.push({
      href: '/',
      label: 'Events',
      mobileLabel: 'Events',
      icon: CalendarCheck2,
      group: 'attendee',
    });
  }
  if (user) {
    links.push({
      href: '/tickets',
      label: 'My Tickets',
      mobileLabel: 'Tickets',
      icon: Ticket,
      group: 'attendee',
    });
    if (canCheckIn) {
      links.push({
        href: '/checkin',
        label: 'Check-In',
        mobileLabel: 'Check-In',
        icon: QrCode,
        group: 'ops',
      });
    }
    links.push({
      href: '/dashboard',
      label: 'Dashboard',
      mobileLabel: isVolunteerOnly ? 'Assigned' : 'Host',
      icon: LayoutDashboard,
      group: 'ops',
    });
  }
  return links;
}

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, emailVerified, signOut } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);

  const { isVolunteerOnly, canCheckIn, roleLabel, isVolunteerBadge } = useNavAccess(
    user,
    emailVerified
  );
  const isSharePage = pathname.startsWith('/e/');
  const visibleLinks = buildNavLinks(user, isSharePage, canCheckIn, isVolunteerOnly);
  const attendeeLinks = visibleLinks.filter((l) => l.group === 'attendee');
  const opsLinks = visibleLinks.filter((l) => l.group === 'ops');

  useEffect(() => {
    if (!accountOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAccountOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [accountOpen]);

  const handleSignOut = async () => {
    await signOut();
    setAccountOpen(false);
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/95 pt-[env(safe-area-inset-top,0px)] backdrop-blur-md">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 md:h-16 lg:px-8">
        <div className="flex min-w-0 items-center gap-6">
          <Link
            href="/"
            className="flex shrink-0 items-center gap-2.5 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/logo-icon.png"
              alt="Tranquilo logo"
              width={36}
              height={36}
              className="h-8 w-8 shrink-0 object-contain md:h-9 md:w-9"
            />
            <div className="flex flex-col leading-none">
              <span className="text-base font-bold tracking-tight text-teal-700 md:text-lg">
                Tranquilo
              </span>
              <span className="hidden text-[11px] font-medium text-slate-500 sm:block">
                Department Events
              </span>
            </div>
          </Link>

          {/* Primary Desktop Navigation — left-aligned beside brand for optical balance */}
          {visibleLinks.length > 0 && (
            <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
              {attendeeLinks.map(({ href, label, icon: Icon }) => {
                const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                      active
                        ? 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-inset ring-teal-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                );
              })}

              {attendeeLinks.length > 0 && opsLinks.length > 0 && (
                <span className="mx-1.5 h-5 w-px bg-slate-200" aria-hidden="true" />
              )}

              {opsLinks.map(({ href, label, icon: Icon }) => {
                const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
                return (
                  <Link
                    key={href}
                    href={href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                      active
                        ? isVolunteerBadge
                          ? 'bg-indigo-50 font-semibold text-indigo-800 ring-1 ring-inset ring-indigo-200'
                          : 'bg-teal-50 font-semibold text-teal-800 ring-1 ring-inset ring-teal-200'
                        : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="h-4 w-4" aria-hidden="true" />
                    <span>{label}</span>
                  </Link>
                );
              })}
            </nav>
          )}
        </div>

        {/* Desktop & Mobile Account Controls */}
        <div className="flex shrink-0 items-center gap-2">
          {user ? (
            <>
              {/* Desktop avatar badge + Sign out */}
              <div className="hidden items-center gap-2.5 md:flex">
                <div
                  className={`flex items-center gap-2 rounded-full border py-1 pl-2 pr-3 ${
                    isVolunteerOnly
                      ? 'border-indigo-200 bg-indigo-50/70'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <span
                    className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-semibold text-white ${
                      isVolunteerBadge ? 'bg-indigo-600' : 'bg-teal-600'
                    }`}
                  >
                    {user.displayName.charAt(0).toUpperCase()}
                  </span>
                  <div className="flex flex-col leading-tight">
                    <span className="max-w-[130px] truncate text-xs font-semibold text-slate-800">
                      {user.displayName}
                    </span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide ${
                        isVolunteerBadge ? 'text-indigo-700' : 'text-teal-700'
                      }`}
                    >
                      {roleLabel}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleSignOut()}
                  className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  <span>Sign out</span>
                </button>
              </div>

              {/* Mobile compact account chip toggling Sign out drawer */}
              <button
                type="button"
                onClick={() => setAccountOpen((prev) => !prev)}
                aria-expanded={accountOpen}
                aria-controls="mobile-account-panel"
                aria-label="Account menu"
                className={`inline-flex min-h-[40px] items-center gap-2 rounded-full border py-1 pl-1.5 pr-2.5 md:hidden ${
                  isVolunteerOnly
                    ? 'border-indigo-200 bg-indigo-50/70'
                    : 'border-slate-200 bg-slate-50'
                }`}
              >
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-white ${
                    isVolunteerBadge ? 'bg-indigo-600' : 'bg-teal-600'
                  }`}
                >
                  {user.displayName.charAt(0).toUpperCase()}
                </span>
                <span
                  className={`text-xs font-semibold ${
                    isVolunteerBadge ? 'text-indigo-800' : 'text-teal-800'
                  }`}
                >
                  {roleLabel}
                </span>
              </button>
            </>
          ) : (
            <Link
              href="/auth"
              className="flex min-h-[40px] items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 md:px-4 md:text-sm"
            >
              <UserIcon className="h-4 w-4" aria-hidden="true" />
              <span>Sign in</span>
            </Link>
          )}
        </div>
      </div>

      {/* Slim Mobile Account Panel (only Sign out & user info — tabs live in MobileBottomNav) */}
      {accountOpen && user && (
        <div
          id="mobile-account-panel"
          className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden"
        >
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold text-slate-900">{user.displayName}</p>
              <p className="truncate text-xs text-slate-500">{user.email}</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sign out</span>
              </button>
              <button
                type="button"
                onClick={() => setAccountOpen(false)}
                aria-label="Close account menu"
                className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
}

export function MobileBottomNav() {
  const pathname = usePathname();
  const { user, emailVerified } = useAuth();
  const { isVolunteerOnly, canCheckIn } = useNavAccess(user, emailVerified);

  // Only show the docked bottom tab bar to signed-in users on mobile
  if (!user) return null;

  const links = buildNavLinks(user, pathname.startsWith('/e/'), canCheckIn, isVolunteerOnly);
  if (links.length === 0) return null;

  return (
    <>
      {/* In-flow spacer so page content and footer scroll completely clear of the fixed tab bar */}
      <div
        className="no-print h-[calc(4rem+env(safe-area-inset-bottom,0px))] md:hidden"
        aria-hidden="true"
      />
      <nav
        aria-label="Mobile navigation"
        className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-slate-200/90 bg-white/95 pb-[max(0.375rem,env(safe-area-inset-bottom,0px))] pl-[env(safe-area-inset-left,0px)] pr-[env(safe-area-inset-right,0px)] backdrop-blur-md md:hidden"
      >
        <ul
          className="mx-auto grid max-w-lg items-stretch"
          style={{ gridTemplateColumns: `repeat(${links.length}, minmax(0, 1fr))` }}
        >
          {links.map(({ href, mobileLabel, icon: Icon }) => {
            const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
            return (
              <li key={href} className="flex">
                <Link
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`relative flex min-h-[52px] w-full flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-teal-600 ${
                    active ? 'font-semibold text-teal-800' : 'font-medium text-slate-600'
                  }`}
                >
                  {active && (
                    <span
                      className="absolute top-0 h-[3px] w-10 rounded-full bg-teal-700"
                      aria-hidden="true"
                    />
                  )}
                  <Icon
                    className={`h-5 w-5 ${active ? 'text-teal-700' : 'text-slate-500'}`}
                    strokeWidth={active ? 2.4 : 1.9}
                    aria-hidden="true"
                  />
                  <span className="truncate">{mobileLabel}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}
