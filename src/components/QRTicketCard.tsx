'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Calendar,
  CalendarPlus,
  Clock,
  MapPin,
  Download,
  Printer,
  CheckCircle2,
  Mail,
} from 'lucide-react';
import type { Registration } from '@/types';
import { formatEventDate, formatTime, getShareableUrl } from '@/lib/utils';
import { buildGoogleCalendarUrl, downloadIcsFile } from '@/lib/calendar';

interface QRTicketCardProps {
  registration: Registration;
  emailMessage?: string;
  eventEndTime?: string;
}

export function QRTicketCard({ registration, emailMessage, eventEndTime }: QRTicketCardProps) {
  const [qrUrl, setQrUrl] = useState<string>('');

  useEffect(() => {
    const payload = JSON.stringify({
      app: 'tranquilo',
      ticketCode: registration.ticketCode,
      eventSlug: registration.eventSlug,
      email: registration.attendeeEmail,
    });
    QRCode.toDataURL(payload, {
      width: 320,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then(setQrUrl)
      .catch(console.error);
  }, [registration]);

  const calendarEvent = {
    title: registration.eventTitle,
    date: registration.eventDate,
    startTime: registration.eventStartTime,
    endTime: eventEndTime,
    venue: registration.eventVenue,
    description: `Ticket Code: ${registration.ticketCode}\nAttendee: ${registration.attendeeName}`,
    url: getShareableUrl(registration.eventSlug),
    uid: registration.ticketCode,
  };
  const googleCalUrl = buildGoogleCalendarUrl(calendarEvent);

  const handleDownload = () => {
    if (!qrUrl) return;
    const a = document.createElement('a');
    a.href = qrUrl;
    a.download = `tranquilo-ticket-${registration.ticketCode}.png`;
    a.click();
  };

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-gradient-to-r from-teal-600 to-emerald-600 px-6 py-5 text-white">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-teal-100">
              Tranquilo Event Pass
            </p>
            <h3 className="mt-1 text-xl font-bold leading-snug">{registration.eventTitle}</h3>
          </div>
          {registration.checkedIn && (
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white backdrop-blur-sm">
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              Checked In
            </span>
          )}
        </div>
      </div>

      <div className="grid gap-6 p-6 sm:grid-cols-[1fr_auto] sm:items-center">
        <div className="space-y-4">
          <div>
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">Attendee</p>
            <p className="text-lg font-semibold text-slate-900">{registration.attendeeName}</p>
            <p className="text-sm text-slate-600">{registration.attendeeEmail}</p>
            {registration.contact && (
              <p className="mt-0.5 text-xs font-medium text-slate-500">
                Contact: {registration.contact}
              </p>
            )}
            {registration.program && (
              <p className="mt-0.5 text-xs font-medium text-teal-700">
                {registration.program}
              </p>
            )}
          </div>

          <div className="grid gap-2 text-sm text-slate-700">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-teal-600" aria-hidden="true" />
              <span>{formatEventDate(registration.eventDate)}</span>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-4 w-4 text-teal-600" aria-hidden="true" />
              <span>{formatTime(registration.eventStartTime)}</span>
            </div>
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-teal-600" aria-hidden="true" />
              <span>{registration.eventVenue}</span>
            </div>
          </div>

          <div className="inline-flex flex-col rounded-xl bg-slate-100 px-4 py-2.5">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
              Ticket Code
            </span>
            <span className="font-mono text-base font-bold tracking-wider text-slate-900">
              {registration.ticketCode}
            </span>
          </div>

          {googleCalUrl && (
            <div className="no-print flex flex-wrap gap-2">
              <a
                href={googleCalUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-800 transition hover:bg-teal-100"
              >
                <CalendarPlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Add to Google Calendar</span>
              </a>
              <button
                type="button"
                onClick={() => downloadIcsFile(calendarEvent, `${registration.eventSlug}.ics`)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Save .ics</span>
              </button>
            </div>
          )}

          {(emailMessage || registration.emailStatus) && (
            <div className="flex items-start gap-2 rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-900">
              <Mail className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-700" aria-hidden="true" />
              <span>
                {emailMessage ||
                  (registration.emailStatus === 'sent'
                    ? `Confirmation email sent to ${registration.attendeeEmail}.`
                    : 'Save or screenshot this QR code ticket for quick check-in at the venue.')}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
          {qrUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrUrl}
              alt={`QR code for ticket ${registration.ticketCode}`}
              className="h-44 w-44 rounded-lg bg-white p-1.5 shadow-sm"
            />
          ) : (
            <div className="flex h-44 w-44 items-center justify-center rounded-lg bg-white text-xs text-slate-400">
              Generating QR...
            </div>
          )}
          <div className="no-print flex w-full gap-2">
            <button
              type="button"
              onClick={handleDownload}
              disabled={!qrUrl}
              className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Save QR</span>
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="flex items-center justify-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-100"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
