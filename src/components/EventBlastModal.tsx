'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertCircle, CheckCircle2, Mail, Send, X } from 'lucide-react';
import {
  BLAST_TEMPLATES,
  MAX_BLAST_RECIPIENTS,
  selectBlastRecipients,
  type BlastAudience,
} from '@/lib/blast';
import type { Registration, TranquiloEvent } from '@/types';

interface EventBlastModalProps {
  event: TranquiloEvent;
  registrations: Registration[];
  senderEmail: string;
  onClose: () => void;
}

export function EventBlastModal({
  event,
  registrations,
  senderEmail,
  onClose,
}: EventBlastModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [audience, setAudience] = useState<BlastAudience>('all');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [includeEventDetails, setIncludeEventDetails] = useState(true);
  const [confirming, setConfirming] = useState(false);
  const [sendingMode, setSendingMode] = useState<'test' | 'blast' | null>(null);
  const [status, setStatus] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) {
      el.showModal();
    }
  }, []);

  const counts = useMemo(() => {
    return {
      all: selectBlastRecipients(registrations, 'all').length,
      not_checked_in: selectBlastRecipients(registrations, 'not_checked_in').length,
      checked_in: selectBlastRecipients(registrations, 'checked_in').length,
    };
  }, [registrations]);

  const recipientCount = counts[audience];
  const exceedsCap = recipientCount > MAX_BLAST_RECIPIENTS;
  const isBusy = sendingMode !== null;

  const audienceOptions: Array<{ value: BlastAudience; label: string; count: number }> = [
    { value: 'all', label: 'All registered', count: counts.all },
    { value: 'not_checked_in', label: 'Not checked in', count: counts.not_checked_in },
    { value: 'checked_in', label: 'Checked in', count: counts.checked_in },
  ];

  const applyTemplate = (templateId: string) => {
    const template = BLAST_TEMPLATES.find((t) => t.id === templateId);
    if (!template) return;
    setAudience(template.audience);
    setSubject(template.subject);
    setMessage(template.message);
    setIncludeEventDetails(template.includeEventDetails);
    setConfirming(false);
    setStatus(null);
  };

  const sendBlast = async (testOnly: boolean) => {
    setStatus(null);
    const trimmedSubject = subject.trim();
    const trimmedMessage = message.trim();
    if (!trimmedSubject || !trimmedMessage) {
      setStatus({ kind: 'error', text: 'Please enter both a subject and message.' });
      return;
    }

    setSendingMode(testOnly ? 'test' : 'blast');
    try {
      const { getFirebaseAuth } = await import('@/lib/firebase');
      const idToken = await getFirebaseAuth()?.currentUser?.getIdToken();
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (idToken) headers.Authorization = `Bearer ${idToken}`;

      const res = await fetch('/api/send-event-blast', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          eventId: event.id,
          audience,
          subject: trimmedSubject,
          message: trimmedMessage,
          includeEventDetails,
          testOnly,
        }),
      });

      const data = (await res.json()) as {
        sent?: boolean;
        previewMode?: boolean;
        failedCount?: number;
        remainingDailyQuota?: number;
        message?: string;
      };

      if (data.previewMode) {
        setStatus({
          kind: 'warning',
          text: data.message || 'Configure email settings to send announcements.',
        });
        setConfirming(false);
        return;
      }

      if (!res.ok || !data.sent) {
        setStatus({
          kind: 'error',
          text: data.message || 'Could not send announcement. Please try again.',
        });
        setConfirming(false);
        return;
      }

      const suffix =
        typeof data.remainingDailyQuota === 'number'
          ? ` (${data.remainingDailyQuota} left in today's safety cap)`
          : '';
      setStatus({
        kind: data.failedCount && data.failedCount > 0 ? 'warning' : 'success',
        text: `${data.message || 'Sent successfully.'}${testOnly ? '' : suffix}`,
      });
      setConfirming(false);
      if (!testOnly) {
        setSubject('');
        setMessage('');
      }
    } catch (err) {
      setStatus({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Network error while sending emails.',
      });
      setConfirming(false);
    } finally {
      setSendingMode(null);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="blast-email-title"
      className="m-auto w-full max-w-xl rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
            <Mail className="h-4.5 w-4.5" aria-hidden="true" />
          </div>
          <div>
            <h2 id="blast-email-title" className="text-lg font-bold text-slate-900">
              Email Attendees
            </h2>
            <p className="text-xs text-slate-500">
              Replies go directly to {senderEmail || 'your account email'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close modal"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <div className="max-h-[76dvh] space-y-5 overflow-y-auto p-6">
        {/* Quick templates */}
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Quick templates
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {BLAST_TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                disabled={isBusy}
                onClick={() => applyTemplate(tpl.id)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-300 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-60"
              >
                {tpl.label}
              </button>
            ))}
          </div>
        </div>

        {/* Audience */}
        <div>
          <p className="text-sm font-medium text-slate-700">Send to</p>
          <div className="mt-2 grid grid-cols-3 gap-2">
            {audienceOptions.map((opt) => {
              const active = audience === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={isBusy}
                  onClick={() => {
                    setAudience(opt.value);
                    setConfirming(false);
                    setStatus(null);
                  }}
                  className={`rounded-xl border px-3 py-2.5 text-left text-xs transition disabled:opacity-60 ${
                    active
                      ? 'border-teal-600 bg-teal-50 text-teal-900 ring-1 ring-teal-600/20'
                      : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <span className="block font-semibold">{opt.label}</span>
                  <span className="mt-0.5 block text-[11px] opacity-80">
                    {opt.count} {opt.count === 1 ? 'person' : 'people'}
                  </span>
                </button>
              );
            })}
          </div>
          {exceedsCap && (
            <p className="mt-2 text-xs font-medium text-amber-800">
              Free Gmail SMTP allows up to {MAX_BLAST_RECIPIENTS} recipients per blast. Try filtering
              by &ldquo;Not checked in&rdquo; or &ldquo;Checked in&rdquo;.
            </p>
          )}
        </div>

        {/* Subject */}
        <div>
          <label htmlFor="blast-subject" className="block text-sm font-medium text-slate-700">
            Subject
          </label>
          <input
            id="blast-subject"
            type="text"
            required
            maxLength={140}
            disabled={isBusy}
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              setConfirming(false);
            }}
            placeholder="e.g. Doors open at 9:30 AM — bring your QR ticket"
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:opacity-60"
          />
          <p className="mt-1 text-[11px] text-slate-500">
            Appears as: <span className="font-medium">[{event.title}]</span>{' '}
            {subject.trim() || 'Your subject'}
          </p>
        </div>

        {/* Message */}
        <div>
          <div className="flex items-center justify-between">
            <label htmlFor="blast-message" className="block text-sm font-medium text-slate-700">
              Message
            </label>
            <span className="text-[11px] text-slate-400">{message.length} / 2000</span>
          </div>
          <textarea
            id="blast-message"
            rows={5}
            required
            maxLength={2000}
            disabled={isBusy}
            value={message}
            onChange={(e) => {
              setMessage(e.target.value);
              setConfirming(false);
            }}
            placeholder="Write your announcement, room change, or reminder..."
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20 disabled:opacity-60"
          />
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-700">
            <input
              type="checkbox"
              checked={includeEventDetails}
              disabled={isBusy}
              onChange={(e) => {
                setIncludeEventDetails(e.target.checked);
                setConfirming(false);
              }}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
            />
            <span>
              <span className="font-semibold text-slate-900">
                Include event date, time, venue &amp; QR ticket link
              </span>
              <span className="mt-0.5 block text-[11px] text-slate-500">
                {includeEventDetails
                  ? 'Best for reminders and venue or schedule updates.'
                  : 'Off for thank-you messages — sends just your personal note.'}
              </span>
            </span>
          </label>
        </div>

        {/* Status feedback */}
        {status && (
          <div
            role="status"
            className={`flex items-start gap-2 rounded-2xl border px-4 py-3 text-xs font-medium ${
              status.kind === 'success'
                ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                : status.kind === 'warning'
                  ? 'border-amber-200 bg-amber-50 text-amber-900'
                  : 'border-rose-200 bg-rose-50 text-rose-900'
            }`}
          >
            {status.kind === 'success' ? (
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />
            ) : (
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            )}
            <span>{status.text}</span>
          </div>
        )}

        {/* Inline confirmation before blasting real attendees */}
        {confirming && (
          <div className="rounded-2xl border border-teal-200 bg-teal-50/80 p-4 text-xs text-teal-950">
            <p className="font-semibold">
              Send this email to {recipientCount}{' '}
              {recipientCount === 1 ? 'attendee' : 'attendees'}?
            </p>
            <p className="mt-1 text-teal-800">
              Each person receives an individual copy so attendee emails stay private.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                disabled={isBusy}
                onClick={() => void sendBlast(false)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
              >
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{sendingMode === 'blast' ? 'Sending...' : 'Confirm & Send'}</span>
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => setConfirming(false)}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-4">
          <button
            type="button"
            disabled={isBusy || !subject.trim() || !message.trim()}
            onClick={() => void sendBlast(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{sendingMode === 'test' ? 'Sending test...' : 'Send test to me'}</span>
          </button>

          {!confirming && (
            <button
              type="button"
              disabled={
                isBusy ||
                !subject.trim() ||
                !message.trim() ||
                recipientCount === 0 ||
                exceedsCap
              }
              onClick={() => {
                setStatus(null);
                setConfirming(true);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" aria-hidden="true" />
              <span>
                Send to {recipientCount} {recipientCount === 1 ? 'attendee' : 'attendees'}
              </span>
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
