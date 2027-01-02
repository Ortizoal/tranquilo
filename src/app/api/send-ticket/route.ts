import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { z } from 'zod';
import { escapeHtml, getAppUrl, sendEmail } from '@/lib/mailer';
import {
  checkDailyEmailQuota,
  checkRateLimit,
  fetchPublishedEventBySlug,
  getClientIp,
  isSameOriginRequest,
  isServerFirebaseConfigured,
} from '@/lib/api-security';
import { formatEventDate, formatTime } from '@/lib/utils';
import { buildGoogleCalendarUrl, buildIcsContent } from '@/lib/calendar';

const payloadSchema = z.object({
  attendeeName: z.string().trim().min(1).max(150),
  attendeeEmail: z.string().trim().email().max(254),
  eventTitle: z.string().trim().min(1).max(200).optional(),
  eventDate: z.string().trim().min(1).max(100).optional(),
  eventStartTime: z.string().trim().min(1).max(100).optional(),
  eventVenue: z.string().trim().min(1).max(250).optional(),
  eventSlug: z.string().trim().min(1).max(120).regex(/^[a-z0-9-]+$/i),
  ticketCode: z.string().trim().toUpperCase().regex(/^TRQ-[A-Z0-9]{4}-[A-Z0-9]{4}$/),
  contact: z.string().trim().max(40).optional(),
  program: z.string().trim().max(120).optional(),
  // Hidden honeypot field — real users leave it empty
  website: z.string().max(200).optional(),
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
        { sent: false, message: 'Invalid registration details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const normalizedEmail = data.attendeeEmail.toLowerCase();

    // Silently drop automated bot submissions that fill the honeypot field
    if (data.website && data.website.trim().length > 0) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message: 'Ticket generated.',
      });
    }

    // Rate-limit by IP and by (eventSlug, email) to protect email sender reputation
    const ip = getClientIp(req);
    const ipLimit = checkRateLimit(`ticket:ip:${ip}`, 8, 10 * 60 * 1000);
    if (!ipLimit.allowed) {
      return NextResponse.json(
        {
          sent: false,
          message:
            'Too many ticket requests from this network. Your QR pass is still saved below — please try again shortly.',
        },
        { status: 429, headers: { 'Retry-After': String(ipLimit.retryAfterSec) } }
      );
    }

    const emailLimit = checkRateLimit(
      `ticket:email:${data.eventSlug}:${normalizedEmail}`,
      2,
      60 * 60 * 1000
    );
    if (!emailLimit.allowed) {
      return NextResponse.json(
        {
          sent: false,
          message:
            'A confirmation email was recently sent for this registration. Check your inbox or spam folder.',
        },
        { status: 429, headers: { 'Retry-After': String(emailLimit.retryAfterSec) } }
      );
    }

    const dailyLimit = checkDailyEmailQuota(400);
    if (!dailyLimit.allowed) {
      return NextResponse.json(
        {
          sent: false,
          message:
            'Daily email limit reached. Please save or screenshot your QR ticket shown below.',
        },
        { status: 429, headers: { 'Retry-After': String(dailyLimit.retryAfterSec) } }
      );
    }

    // Verify the event exists & is published in Firestore and pull trusted event details
    // so attackers cannot inject spoofed titles, venues, or phishing text into emails.
    let eventTitle = data.eventTitle || '';
    let eventDate = data.eventDate || '';
    let eventStartTime = data.eventStartTime || '';
    let eventVenue = data.eventVenue || '';
    let rawDate = '';
    let rawStartTime = '';
    let rawEndTime = '';

    if (isServerFirebaseConfigured()) {
      let verifiedEvent;
      try {
        verifiedEvent = await fetchPublishedEventBySlug(data.eventSlug);
      } catch (err) {
        console.error('Event verification error:', err);
        return NextResponse.json(
          {
            sent: false,
            message:
              'Could not verify the event right now to send an email. Please save your QR ticket shown below.',
          },
          { status: 503 }
        );
      }

      if (!verifiedEvent) {
        return NextResponse.json(
          { sent: false, message: 'Event not found or not currently published.' },
          { status: 404 }
        );
      }

      if (verifiedEvent.capacity > 0 && verifiedEvent.registeredCount > verifiedEvent.capacity) {
        return NextResponse.json(
          { sent: false, message: 'This event has reached full capacity.' },
          { status: 409 }
        );
      }

      eventTitle = verifiedEvent.title;
      eventDate = formatEventDate(verifiedEvent.date);
      eventStartTime = formatTime(verifiedEvent.startTime);
      eventVenue = verifiedEvent.venue;
      rawDate = verifiedEvent.date;
      rawStartTime = verifiedEvent.startTime;
      rawEndTime = verifiedEvent.endTime;
    }

    const qrPayload = JSON.stringify({
      app: 'tranquilo',
      ticketCode: data.ticketCode,
      eventSlug: data.eventSlug,
      email: normalizedEmail,
    });

    const qrBuffer = await QRCode.toBuffer(qrPayload, {
      width: 360,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    const qrDataUrl = `data:image/png;base64,${qrBuffer.toString('base64')}`;

    const appUrl = getAppUrl();
    const eventUrl = appUrl ? `${appUrl}/e/${encodeURIComponent(data.eventSlug)}` : '';
    const calendarEvent =
      rawDate && rawStartTime
        ? {
            title: eventTitle,
            date: rawDate,
            startTime: rawStartTime,
            endTime: rawEndTime || undefined,
            venue: eventVenue,
            description: `Ticket Code: ${data.ticketCode}\nAttendee: ${data.attendeeName}`,
            url: eventUrl || undefined,
            uid: data.ticketCode,
          }
        : null;
    const googleCalUrl = calendarEvent ? buildGoogleCalendarUrl(calendarEvent) : null;
    const icsContent = calendarEvent ? buildIcsContent(calendarEvent) : null;

    const html = `
      <!doctype html>
      <html lang="en">
        <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
            <tr>
              <td style="background:linear-gradient(135deg,#0d9488,#047857);padding:28px 32px;color:#ffffff;">
                ${appUrl ? `<div style="display:inline-block;background:#ffffff;border-radius:10px;padding:6px;margin-bottom:10px;"><img src="${escapeHtml(appUrl)}/logo-icon.png" alt="Tranquilo" width="28" height="28" style="display:block;" /></div>` : ''}
                <p style="margin:0;font-size:13px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">Tranquilo Event Pass</p>
                <h1 style="margin:8px 0 0;font-size:24px;line-height:1.25;">You're registered!</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:28px 32px;">
                <p style="margin:0 0 16px;font-size:15px;line-height:1.5;">Hi <strong>${escapeHtml(data.attendeeName)}</strong>,</p>
                <p style="margin:0 0 20px;font-size:15px;line-height:1.5;color:#334155;">
                  Your seat is confirmed for <strong>${escapeHtml(eventTitle)}</strong>. Present the QR code below at the venue so our team can check you in.
                </p>

                <div style="background:#f1f5f9;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Date:</strong> ${escapeHtml(eventDate)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Time:</strong> ${escapeHtml(eventStartTime)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Venue:</strong> ${escapeHtml(eventVenue)}</p>
                  ${data.contact ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Contact:</strong> ${escapeHtml(data.contact)}</p>` : ''}
                  ${data.program ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Class / Program:</strong> ${escapeHtml(data.program)}</p>` : ''}
                  <p style="margin:8px 0 0;font-size:13px;color:#0f766e;"><strong>Ticket Code:</strong> <span style="font-family:monospace;font-size:15px;">${escapeHtml(data.ticketCode)}</span></p>
                </div>

                <div style="text-align:center;padding:20px;border:1px dashed #cbd5e1;border-radius:12px;background:#ffffff;">
                  <img src="cid:tranquilo-qr-ticket" alt="QR Code Ticket ${escapeHtml(data.ticketCode)}" width="220" height="220" style="display:block;margin:0 auto;border-radius:8px;" />
                  <p style="margin:12px 0 0;font-size:12px;color:#64748b;">Scan this QR code at the event check-in desk</p>
                </div>

                ${
                  eventUrl || googleCalUrl
                    ? `<p style="margin:24px 0 0;text-align:center;">
                        ${googleCalUrl ? `<a href="${escapeHtml(googleCalUrl)}" style="display:inline-block;margin:4px 6px;padding:10px 18px;background:#f0fdfa;color:#0f766e;border:1px solid #99f6e4;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">Add to Google Calendar</a>` : ''}
                        ${eventUrl ? `<a href="${escapeHtml(eventUrl)}" style="display:inline-block;margin:4px 6px;padding:10px 18px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">View Event Details</a>` : ''}
                      </p>`
                    : ''
                }
                ${icsContent ? `<p style="margin:12px 0 0;text-align:center;font-size:12px;color:#64748b;">A calendar file (.ics) is also attached for Apple Calendar and Outlook.</p>` : ''}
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

    // Refuse unauthenticated real SMTP/Resend relay when Firebase is not configured
    if (!isServerFirebaseConfigured()) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Ticket generated! Configure Firebase and email settings in Vercel/.env.local to send confirmation emails automatically.',
        qrDataUrl,
      });
    }

    const result = await sendEmail({
      to: normalizedEmail,
      subject: `Your Ticket: ${eventTitle} (${data.ticketCode})`,
      html,
      attachments: [
        {
          filename: `tranquilo-ticket-${data.ticketCode}.png`,
          content: qrBuffer,
          contentId: 'tranquilo-qr-ticket',
          contentType: 'image/png',
        },
        ...(icsContent
          ? [
              {
                filename: `${data.eventSlug}.ics`,
                content: Buffer.from(icsContent, 'utf-8'),
                contentType: 'text/calendar; charset=utf-8; method=PUBLISH',
              },
            ]
          : []),
      ],
    });

    if (result.previewMode) {
      return NextResponse.json({
        sent: false,
        previewMode: true,
        message:
          'Ticket generated! Configure RESEND_API_KEY or SMTP_* in Vercel/.env.local to send confirmation emails automatically.',
        qrDataUrl,
      });
    }

    if (!result.sent) {
      return NextResponse.json({
        sent: false,
        provider: result.provider,
        message: `Ticket generated, but email delivery failed: ${result.errorMessage || 'Unknown error'}`,
        qrDataUrl,
      });
    }

    return NextResponse.json({
      sent: true,
      provider: result.provider,
      message: `Confirmation email with QR ticket sent to ${normalizedEmail}.`,
      qrDataUrl,
    });
  } catch (err) {
    console.error('send-ticket error:', err);
    return NextResponse.json(
      { sent: false, message: 'Failed to generate or send ticket email.' },
      { status: 500 }
    );
  }
}
