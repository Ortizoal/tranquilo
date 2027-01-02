'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
  CalendarCheck2,
  LayoutDashboard,
  QrCode,
  Ticket,
  Menu,
  X,
  LogOut,
  User as UserIcon,
} from 'lucide-react';
import { useAuth } from './AuthProvider';
import { getUserEventAccess, type UserEventAccess } from '@/lib/store';

export function Navbar() {
  const pathname = usePathname();
  const router = useRouter();
  const { user, emailVerified, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [accessState, setAccessState] = useState<{ uid: string; access: UserEventAccess } | null>(
    null
  );

  useEffect(() => {
    if (!user || user.role === 'executive') return;
    let active = true;
    getUserEventAccess(user, emailVerified)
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

  const isSharePage = pathname.startsWith('/e/');

  const navLinks = [
    { href: '/', label: 'Events', icon: CalendarCheck2, show: !isSharePage || Boolean(user) },
    { href: '/tickets', label: 'My Tickets', icon: Ticket, show: Boolean(user) },
    { href: '/checkin', label: 'Check-In', icon: QrCode, show: Boolean(user) },
    { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard, show: Boolean(user) },
  ];
  const visibleLinks = navLinks.filter((l) => l.show);

  const handleSignOut = async () => {
    await signOut();
    setMobileOpen(false);
    router.push('/');
  };

  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo-icon.png"
            alt="Tranquilo logo"
            width={36}
            height={36}
            className="h-9 w-9 shrink-0 object-contain"
          />
          <div className="flex flex-col leading-none">
            <span className="text-lg font-bold tracking-tight text-teal-700">Tranquilo</span>
            <span className="text-[11px] font-medium text-slate-500">Department Events</span>
          </div>
        </Link>

        {/* Primary Navigation */}
        {visibleLinks.length > 0 && (
          <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
            {visibleLinks.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600 ${
                    active
                      ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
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

        {/* Auth Actions */}
        <div className="hidden items-center gap-3 md:flex">
          {user ? (
            <>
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
                onClick={handleSignOut}
                className="flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
              >
                <LogOut className="h-4 w-4" aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <Link
              href="/auth"
              className="flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-600"
            >
              <UserIcon className="h-4 w-4" aria-hidden="true" />
              <span>Sign in</span>
            </Link>
          )}
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-site-menu"
          className="inline-flex items-center justify-center rounded-lg border border-slate-200 p-2 text-slate-700 hover:bg-slate-100 md:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
          <span className="sr-only">Toggle navigation menu</span>
        </button>
      </div>

      {/* Mobile Menu */}
      {mobileOpen && (
        <div
          id="mobile-site-menu"
          className="border-t border-slate-200 bg-white px-4 py-3 shadow-lg md:hidden"
        >
          <nav aria-label="Mobile" className="flex flex-col gap-1">
            {visibleLinks.map(({ href, label, icon: Icon }) => {
              const active = href === '/' ? pathname === '/' : pathname.startsWith(href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => setMobileOpen(false)}
                  className={`flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? 'bg-teal-50 text-teal-800 ring-1 ring-inset ring-teal-200'
                      : 'text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                  <span>{label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="mt-3 border-t border-slate-200 pt-3">
            {user ? (
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {user.displayName}
                  </p>
                  <p className="flex flex-wrap items-center gap-1.5 truncate text-xs text-slate-500">
                    <span className="truncate">{user.email}</span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                        isVolunteerBadge
                          ? 'bg-indigo-50 text-indigo-700 ring-1 ring-inset ring-indigo-200'
                          : 'bg-teal-50 text-teal-700 ring-1 ring-inset ring-teal-200'
                      }`}
                    >
                      {roleLabel}
                    </span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  Sign out
                </button>
              </div>
            ) : (
              <Link
                href="/auth"
                onClick={() => setMobileOpen(false)}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                <UserIcon className="h-4 w-4" aria-hidden="true" />
                <span>Sign in / Create account</span>
              </Link>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
