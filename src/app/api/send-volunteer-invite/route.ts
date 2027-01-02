import { NextResponse } from 'next/server';
import { z } from 'zod';
import { escapeHtml, getAppUrl, sendEmail } from '@/lib/mailer';
import {
  checkDailyEmailQuota,
  checkRateLimit,
  fetchEventAndCallerRole,
  getClientIp,
  isSameOriginRequest,
  isServerFirebaseConfigured,
  isVolunteerAssignedToEvent,
  verifyFirebaseIdToken,
} from '@/lib/api-security';
import { formatEventDate, formatTime } from '@/lib/utils';

const payloadSchema = z.object({
  volunteerEmail: z.string().trim().email().max(254),
  eventId: z.string().trim().min(1).max(128).regex(/^[a-zA-Z0-9_-]+$/),
  // Optional fallback display fields (ignored when Firebase verification is active)
  eventTitle: z.string().trim().max(200).optional(),
  eventDate: z.string().trim().max(100).optional(),
  eventStartTime: z.string().trim().max(100).optional(),
  eventVenue: z.string().trim().max(250).optional(),
  inviterName: z.string().trim().max(150).optional(),
  inviterEmail: z.string().trim().email().optional(),
});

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
        { sent: false, message: 'Invalid volunteer invite details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const normalizedEmail = data.volunteerEmail.toLowerCase();

    // Refuse unauthenticated email relay in non-Firebase environments
    if (!isServerFirebaseConfigured()) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Volunteer added! Configure Firebase and email settings in Vercel/.env.local to send invite emails automatically.',
      });
    }

    // Cryptographically verify Firebase ID token via Identity Toolkit REST API
    const caller = await verifyFirebaseIdToken(req);
    if (!caller) {
      return NextResponse.json(
        { sent: false, message: 'Authentication required to send volunteer invites.' },
        { status: 401 }
      );
    }

    // Rate-limit per authenticated user and per (eventId, volunteerEmail)
    const ip = getClientIp(req);
    const callerLimit = checkRateLimit(`invite:caller:${caller.uid}:${ip}`, 20, 10 * 60 * 1000);
    if (!callerLimit.allowed) {
      return NextResponse.json(
        { sent: false, message: 'Too many invite emails sent. Please wait a few minutes.' },
        { status: 429, headers: { 'Retry-After': String(callerLimit.retryAfterSec) } }
      );
    }

    const pairLimit = checkRateLimit(
      `invite:pair:${data.eventId}:${normalizedEmail}`,
      1,
      5 * 60 * 1000
    );
    if (!pairLimit.allowed) {
      return NextResponse.json(
        {
          sent: false,
          message: `An invite email was already sent to ${normalizedEmail} recently.`,
        },
        { status: 429, headers: { 'Retry-After': String(pairLimit.retryAfterSec) } }
      );
    }

    const dailyLimit = checkDailyEmailQuota(400);
    if (!dailyLimit.allowed) {
      return NextResponse.json(
        { sent: false, message: 'Daily email limit reached. Please try again tomorrow.' },
        { status: 429, headers: { 'Retry-After': String(dailyLimit.retryAfterSec) } }
      );
    }

    // Verify caller owns the event or is an executive, and volunteerEmail is assigned in the subcollection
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
        { sent: false, message: 'Only the event host or a department executive can send invites.' },
        { status: 403 }
      );
    }

    const isAssigned = await isVolunteerAssignedToEvent({
      eventId: data.eventId,
      volunteerEmail: normalizedEmail,
      idToken: caller.idToken,
    });
    if (!isAssigned) {
      return NextResponse.json(
        {
          sent: false,
          message: 'Add this email to the event’s volunteer list before sending an invitation.',
        },
        { status: 403 }
      );
    }

    const eventTitle = verifiedEvent.title;
    const eventDate = formatEventDate(verifiedEvent.date);
    const eventStartTime = formatTime(verifiedEvent.startTime);
    const eventVenue = verifiedEvent.venue;
    const inviterName = caller.displayName || verifiedEvent.organizerName || 'An event organizer';

    const appUrl = getAppUrl();
    const checkInUrl = appUrl ? `${appUrl}/checkin?eventId=${encodeURIComponent(data.eventId)}` : '';
    const authUrl = appUrl ? `${appUrl}/auth` : '';

    const html = `
      <!doctype html>
      <html lang="en">
        <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background:linear-gradient(135deg,#0f172a,#0f766e);padding:28px 32px;color:#ffffff;">
                ${appUrl ? `<div style="display:inline-block;background:#ffffff;border-radius:10px;padding:6px;margin-bottom:10px;"><img src="${escapeHtml(appUrl)}/logo-icon.png" alt="Tranquilo" width="28" height="28" style="display:block;" /></div>` : ''}
                <p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">Tranquilo Volunteer Invite</p>
                <h1 style="margin:8px 0 0;font-size:24px;line-height:1.25;">You&apos;ve been granted check-in access</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hi,</p>
                <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#334155;">
                  <strong>${escapeHtml(inviterName)}</strong> has added you as a <strong>Check-In Volunteer</strong> for <strong>${escapeHtml(eventTitle)}</strong>. You can now scan attendee QR code tickets and check guests in during the event.
                </p>

                <div style="background:#f1f5f9;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Event:</strong> ${escapeHtml(eventTitle)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Date:</strong> ${escapeHtml(eventDate)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Time:</strong> ${escapeHtml(eventStartTime)}</p>
                  <p style="margin:0;font-size:14px;"><strong>Venue:</strong> ${escapeHtml(eventVenue)}</p>
                </div>

                <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#334155;">
                  To get started, sign in or create a free Tranquilo account using this exact email address (<strong>${escapeHtml(normalizedEmail)}</strong>), then open the QR Check-In Scanner.
                </p>

                ${checkInUrl ? `
                  <p style="margin:24px 0 12px;text-align:center;">
                    <a href="${escapeHtml(checkInUrl)}" style="display:inline-block;padding:12px 24px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:10px;font-size:14px;font-weight:600;">Open QR Check-In Scanner</a>
                  </p>
                ` : ''}
                ${authUrl ? `
                  <p style="margin:0;text-align:center;font-size:12px;color:#64748b;">
                    Need an account? <a href="${escapeHtml(authUrl)}" style="color:#0f766e;font-weight:600;text-decoration:none;">Sign in / Create account</a>
                  </p>
                ` : ''}
              </td>
            </tr>
            <tr>
              <td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
                Sent by Tranquilo · Department Event Management
              </td>
            </tr>
          </table>
        </body>
      </html>
    `;

    const result = await sendEmail({
      to: normalizedEmail,
      subject: `Volunteer Check-In Access: ${eventTitle}`,
      html,
    });

    if (result.previewMode) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Volunteer added! Configure email settings in Vercel/.env.local to send invite emails automatically.',
      });
    }

    if (!result.sent) {
      return NextResponse.json({
        sent: false,
        provider: result.provider,
        message: `Volunteer added, but email failed: ${result.errorMessage || 'Unknown error'}`,
      });
    }

    return NextResponse.json({
      sent: true,
      provider: result.provider,
      message: `Invitation email sent to ${normalizedEmail}.`,
    });
  } catch (err) {
    console.error('send-volunteer-invite error:', err);
    return NextResponse.json(
      { sent: false, message: 'Volunteer added, but could not send invitation email.' },
      { status: 500 }
    );
  }
}
