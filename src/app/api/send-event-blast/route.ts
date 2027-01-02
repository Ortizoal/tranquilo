import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getAppUrl, sendEmail } from '@/lib/mailer';
import {
  checkDailyEmailQuota,
  checkRateLimit,
  fetchEventAndCallerRole,
  fetchRegistrationsForEvent,
  getClientIp,
  isSameOriginRequest,
  isServerFirebaseConfigured,
  reserveDailyEmailQuota,
  verifyFirebaseIdToken,
} from '@/lib/api-security';
import {
  MAX_BLAST_RECIPIENTS,
  buildBlastEmailHtml,
  sanitizeEmailHeader,
  selectBlastRecipients,
  type BlastRecipient,
} from '@/lib/blast';
import { formatEventDate, formatTime } from '@/lib/utils';

export const maxDuration = 60;

const payloadSchema = z.object({
  eventId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  audience: z.enum(['all', 'not_checked_in', 'checked_in']),
  subject: z.string().trim().min(1).max(140),
  message: z.string().trim().min(1).max(2000),
  includeEventDetails: z.boolean().optional(),
  testOnly: z.boolean().optional(),
});

const SEND_CONCURRENCY = 5;

export async function POST(req: Request) {
  try {
    if (!isSameOriginRequest(req)) {
      return NextResponse.json(
        { sent: false, message: 'Forbidden request origin.' },
        { status: 403 }
      );
    }

    const body = await req.json();
    const parsed = payloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { sent: false, message: 'Please enter a valid subject and message.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const cleanSubject = sanitizeEmailHeader(data.subject);
    if (!cleanSubject) {
      return NextResponse.json(
        { sent: false, message: 'Subject cannot be empty.' },
        { status: 400 }
      );
    }

    if (!isServerFirebaseConfigured()) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Preview mode: Configure Firebase and SMTP/Resend in Vercel/.env.local to send event updates to attendees.',
      });
    }

    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return NextResponse.json(
        { sent: false, message: 'Please sign in with a verified email to send announcements.' },
        { status: 401 }
      );
    }

    const { event: verifiedEvent, role } = await fetchEventAndCallerRole({
      eventId: data.eventId,
      uid: caller.uid,
      idToken: caller.idToken,
    });

    if (!verifiedEvent) {
      return NextResponse.json(
        { sent: false, message: 'Event not found or you do not have permission to manage it.' },
        { status: 404 }
      );
    }

    const isAuthorized = verifiedEvent.organizerId === caller.uid || role === 'executive';
    if (!isAuthorized) {
      return NextResponse.json(
        { sent: false, message: 'Only the event host or a department executive can email attendees.' },
        { status: 403 }
      );
    }

    const ip = getClientIp(req);
    let recipients: BlastRecipient[] = [];
    let remainingDailyQuota: number | undefined;

    if (data.testOnly) {
      const testLimit = checkRateLimit(`blast-test:${caller.uid}:${ip}`, 5, 10 * 60 * 1000);
      if (!testLimit.allowed) {
        return NextResponse.json(
          { sent: false, message: 'Too many test emails sent. Please wait a few minutes.' },
          { status: 429, headers: { 'Retry-After': String(testLimit.retryAfterSec) } }
        );
      }

      const dailyLimit = checkDailyEmailQuota(400);
      if (!dailyLimit.allowed) {
        return NextResponse.json(
          { sent: false, message: 'Daily email safety limit reached. Please try again tomorrow.' },
          { status: 429, headers: { 'Retry-After': String(dailyLimit.retryAfterSec) } }
        );
      }

      recipients = [
        {
          email: caller.email,
          name: caller.displayName?.trim() || verifiedEvent.organizerName || 'Organizer',
          ticketCode: 'TRQ-TEST-0000',
        },
      ];
    } else {
      // Load trusted recipient list from Firestore using the caller's verified token
      const registrations = await fetchRegistrationsForEvent({
        eventId: data.eventId,
        idToken: caller.idToken,
      });
      recipients = selectBlastRecipients(registrations, data.audience);

      if (recipients.length === 0) {
        return NextResponse.json(
          { sent: false, message: 'No registered attendees match the selected audience.' },
          { status: 400 }
        );
      }

      if (recipients.length > MAX_BLAST_RECIPIENTS) {
        return NextResponse.json(
          {
            sent: false,
            message: `To protect your free Gmail SMTP limit, send up to ${MAX_BLAST_RECIPIENTS} emails per update (this group has ${recipients.length}). Try filtering by Not checked in or Checked in.`,
          },
          { status: 400 }
        );
      }

      const blastLimit = checkRateLimit(`blast:${data.eventId}:${caller.uid}`, 3, 10 * 60 * 1000);
      if (!blastLimit.allowed) {
        return NextResponse.json(
          {
            sent: false,
            message: 'You recently sent announcements for this event. Please wait a few minutes before sending another.',
          },
          { status: 429, headers: { 'Retry-After': String(blastLimit.retryAfterSec) } }
        );
      }

      const quota = reserveDailyEmailQuota(recipients.length, 400);
      if (!quota.allowed) {
        return NextResponse.json(
          {
            sent: false,
            message: `This blast needs ${recipients.length} emails, but only ${quota.remaining} remain in today's 400-email safety limit.`,
          },
          { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
        );
      }
      remainingDailyQuota = quota.remaining;
    }

    const appUrl = getAppUrl();
    const eventUrl = appUrl ? `${appUrl}/e/${encodeURIComponent(verifiedEvent.slug)}` : undefined;
    const ticketsUrl = appUrl ? `${appUrl}/tickets` : undefined;
    const safeEventTitle = sanitizeEmailHeader(verifiedEvent.title);
    const fullSubject = `${data.testOnly ? '[TEST] ' : ''}[${safeEventTitle}] ${cleanSubject}`;
    const eventDate = formatEventDate(verifiedEvent.date);
    const eventStartTime = formatTime(verifiedEvent.startTime);
    const senderName = caller.displayName?.trim() || verifiedEvent.organizerName || 'Event Organizer';

    const sendOne = async (recipient: BlastRecipient) => {
      const html = buildBlastEmailHtml({
        recipientName: recipient.name,
        eventTitle: verifiedEvent.title,
        eventDate,
        eventStartTime,
        eventVenue: verifiedEvent.venue,
        senderName,
        senderEmail: caller.email,
        message: data.message,
        appUrl: appUrl || undefined,
        eventUrl,
        ticketsUrl,
        ticketCode: recipient.ticketCode,
        includeEventDetails: data.includeEventDetails !== false,
        isTest: Boolean(data.testOnly),
      });
      return sendEmail({
        to: recipient.email,
        subject: fullSubject,
        html,
        replyTo: caller.email,
      });
    };

    // Probe the first recipient before fanning out so previewMode fails fast
    const firstResult = await sendOne(recipients[0]);
    if (firstResult.previewMode) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Configure RESEND_API_KEY or SMTP_* in Vercel/.env.local to send event updates to attendees.',
      });
    }

    let sentCount = firstResult.sent ? 1 : 0;
    let failedCount = firstResult.sent ? 0 : 1;
    let lastError = firstResult.errorMessage;

    const rest = recipients.slice(1);
    for (let i = 0; i < rest.length; i += SEND_CONCURRENCY) {
      const batch = rest.slice(i, i + SEND_CONCURRENCY);
      const settled = await Promise.allSettled(batch.map((r) => sendOne(r)));
      for (const item of settled) {
        if (item.status === 'fulfilled' && item.value.sent) {
          sentCount++;
        } else {
          failedCount++;
          if (item.status === 'fulfilled' && item.value.errorMessage) {
            lastError = item.value.errorMessage;
          } else if (item.status === 'rejected') {
            lastError = item.reason instanceof Error ? item.reason.message : 'Send error';
          }
        }
      }
    }

    if (sentCount === 0) {
      return NextResponse.json(
        {
          sent: false,
          sentCount,
          failedCount,
          totalRecipients: recipients.length,
          message: `Could not send email${lastError ? `: ${lastError}` : '.'}`,
        },
        { status: 502 }
      );
    }

    const message = data.testOnly
      ? `Test preview sent to ${caller.email}.`
      : failedCount > 0
        ? `Sent to ${sentCount} of ${recipients.length} attendees (${failedCount} failed).`
        : `Announcement sent to ${sentCount} ${sentCount === 1 ? 'attendee' : 'attendees'}.`;

    return NextResponse.json({
      sent: true,
      testOnly: Boolean(data.testOnly),
      sentCount,
      failedCount,
      totalRecipients: recipients.length,
      ...(remainingDailyQuota !== undefined ? { remainingDailyQuota } : {}),
      message,
    });
  } catch (err) {
    console.error('send-event-blast error:', err);
    return NextResponse.json(
      { sent: false, message: 'Failed to send event announcement.' },
      { status: 500 }
    );
  }
}
