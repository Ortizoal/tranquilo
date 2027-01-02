export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export type BlastAudience = 'all' | 'not_checked_in' | 'checked_in';

export const MAX_BLAST_RECIPIENTS = 100;

export interface BlastCandidate {
  attendeeEmail: string;
  attendeeName: string;
  checkedIn: boolean;
  ticketCode?: string;
}

export interface BlastRecipient {
  email: string;
  name: string;
  ticketCode?: string;
}

export interface BlastTemplate {
  id: string;
  label: string;
  audience: BlastAudience;
  subject: string;
  message: string;
  includeEventDetails: boolean;
}

export const BLAST_TEMPLATES: BlastTemplate[] = [
  {
    id: 'reminder',
    label: 'Starting soon reminder',
    audience: 'not_checked_in',
    subject: 'Reminder: We start soon!',
    message:
      'Just a quick reminder that the event is coming up soon.\n\nPlease arrive a few minutes early and have your QR ticket ready at the check-in desk for fast entry. See you there!',
    includeEventDetails: true,
  },
  {
    id: 'update',
    label: 'Venue or time update',
    audience: 'all',
    subject: 'Important event update',
    message:
      'We have an important update about the event schedule/venue.\n\nPlease double-check the details below before heading over. Reply to this email if you have any questions.',
    includeEventDetails: true,
  },
  {
    id: 'thanks',
    label: 'Thank you for attending',
    audience: 'checked_in',
    subject: 'Thank you for joining us!',
    message:
      'Thank you for coming out and making the event a great success!\n\nWe appreciate your time and energy. Stay tuned for more upcoming department events.',
    includeEventDetails: false,
  },
];

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function sanitizeEmailHeader(text: string): string {
  return text.replace(/[\r\n\t\u0000-\u001f\u007f]+/g, ' ').trim();
}

export function selectBlastRecipients(
  candidates: BlastCandidate[],
  audience: BlastAudience
): BlastRecipient[] {
  const seen = new Set<string>();
  const selected: BlastRecipient[] = [];

  for (const reg of candidates) {
    if (audience === 'not_checked_in' && reg.checkedIn) continue;
    if (audience === 'checked_in' && !reg.checkedIn) continue;

    const email = (reg.attendeeEmail || '').trim().toLowerCase();
    if (!email || !SIMPLE_EMAIL_RE.test(email) || seen.has(email)) continue;
    seen.add(email);

    selected.push({
      email,
      name: (reg.attendeeName || '').trim() || 'Attendee',
      ...(reg.ticketCode ? { ticketCode: reg.ticketCode.trim() } : {}),
    });
  }

  return selected;
}

export interface BlastEmailHtmlInput {
  recipientName: string;
  eventTitle: string;
  eventDate: string;
  eventStartTime: string;
  eventVenue: string;
  senderName: string;
  senderEmail?: string;
  message: string;
  appUrl?: string;
  eventUrl?: string;
  ticketsUrl?: string;
  ticketCode?: string;
  includeEventDetails?: boolean;
  isTest?: boolean;
}

export function buildBlastEmailHtml(input: BlastEmailHtmlInput): string {
  const safeMessageHtml = escapeHtml(input.message).replace(/\r?\n/g, '<br />');
  const includeDetails = input.includeEventDetails !== false;
  const testBanner = input.isTest
    ? `<div style="background:#fef3c7;border:1px solid #fcd34d;color:#92400e;border-radius:10px;padding:10px 14px;margin-bottom:20px;font-size:13px;"><strong>Test preview:</strong> This message was sent only to you so you can check formatting before emailing attendees.</div>`
    : '';

  return `
    <!doctype html>
    <html lang="en">
      <body style="margin:0;padding:24px;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;border:1px solid #e2e8f0;">
          <tr>
            <td style="background:linear-gradient(135deg,#0f172a,#0f766e);padding:26px 32px;color:#ffffff;">
              ${input.appUrl ? `<div style="display:inline-block;background:#ffffff;border-radius:10px;padding:6px;margin-bottom:10px;"><img src="${escapeHtml(input.appUrl)}/logo-icon.png" alt="Tranquilo" width="28" height="28" style="display:block;" /></div>` : ''}
              <p style="margin:0;font-size:12px;letter-spacing:0.08em;text-transform:uppercase;opacity:0.9;">Event Announcement</p>
              <h1 style="margin:8px 0 0;font-size:22px;line-height:1.25;">${escapeHtml(input.eventTitle)}</h1>
            </td>
          </tr>
          <tr>
            <td style="padding:28px 32px;">
              ${testBanner}
              <p style="margin:0 0 14px;font-size:15px;line-height:1.5;">Hi <strong>${escapeHtml(input.recipientName)}</strong>,</p>
              <div style="margin:0 0 ${includeDetails ? '22px' : '0'};font-size:15px;line-height:1.6;color:#1e293b;">${safeMessageHtml}</div>

              ${
                includeDetails
                  ? `<div style="background:#f1f5f9;border-radius:12px;padding:14px 18px;margin-bottom:22px;">
                      <p style="margin:0 0 6px;font-size:13px;"><strong>Date:</strong> ${escapeHtml(input.eventDate)}</p>
                      <p style="margin:0 0 6px;font-size:13px;"><strong>Time:</strong> ${escapeHtml(input.eventStartTime)}</p>
                      <p style="margin:0;font-size:13px;"><strong>Venue:</strong> ${escapeHtml(input.eventVenue)}</p>
                      ${input.ticketCode ? `<p style="margin:8px 0 0;font-size:12px;color:#0f766e;"><strong>Your Ticket Code:</strong> <span style="font-family:monospace;font-size:13px;">${escapeHtml(input.ticketCode)}</span></p>` : ''}
                    </div>`
                  : ''
              }

              ${
                includeDetails && (input.eventUrl || input.ticketsUrl)
                  ? `<p style="margin:20px 0 0;text-align:center;">
                      ${input.eventUrl ? `<a href="${escapeHtml(input.eventUrl)}" style="display:inline-block;margin:4px 6px;padding:10px 18px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">View Event Details</a>` : ''}
                      ${input.ticketsUrl ? `<a href="${escapeHtml(input.ticketsUrl)}" style="display:inline-block;margin:4px 6px;padding:10px 18px;background:#f0fdfa;color:#0f766e;border:1px solid #99f6e4;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">My QR Ticket</a>` : ''}
                    </p>`
                  : ''
              }
            </td>
          </tr>
          <tr>
            <td style="padding:16px 32px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;text-align:center;">
              Sent by ${escapeHtml(input.senderName)} via Tranquilo${input.senderEmail ? ` · Reply directly to reach the host` : ''}
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}
