import { NextResponse } from 'next/server';
import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { z } from 'zod';

const payloadSchema = z.object({
  volunteerEmail: z.string().email(),
  eventId: z.string().min(1),
  eventTitle: z.string().min(1).max(200),
  eventDate: z.string().min(1),
  eventStartTime: z.string().min(1),
  eventVenue: z.string().min(1),
  inviterName: z.string().min(1).max(150),
  inviterEmail: z.string().email().optional(),
});

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const parsed = payloadSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { sent: false, message: 'Invalid volunteer invite details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const normalizedEmail = data.volunteerEmail.trim().toLowerCase();
    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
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
                  <strong>${escapeHtml(data.inviterName)}</strong> has added you as a <strong>Check-In Volunteer</strong> for <strong>${escapeHtml(data.eventTitle)}</strong>. You can now scan attendee QR code tickets and check guests in during the event.
                </p>

                <div style="background:#f1f5f9;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Event:</strong> ${escapeHtml(data.eventTitle)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Date:</strong> ${escapeHtml(data.eventDate)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Time:</strong> ${escapeHtml(data.eventStartTime)}</p>
                  <p style="margin:0;font-size:14px;"><strong>Venue:</strong> ${escapeHtml(data.eventVenue)}</p>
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

    // Provider 1: Resend
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const from = process.env.EMAIL_FROM || 'Tranquilo Events <onboarding@resend.dev>';
      const { error } = await resend.emails.send({
        from,
        to: normalizedEmail,
        subject: `Volunteer Check-In Access: ${data.eventTitle}`,
        html,
      });

      if (error) {
        console.error('Resend volunteer invite error:', error);
        return NextResponse.json({
          sent: false,
          provider: 'resend',
          message: `Volunteer added, but email failed: ${error.message}`,
        });
      }

      return NextResponse.json({
        sent: true,
        provider: 'resend',
        message: `Invitation email sent to ${normalizedEmail}.`,
      });
    }

    // Provider 2: SMTP (Gmail App Password, etc.)
    if (process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS) {
      const port = Number(process.env.SMTP_PORT || 587);
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST,
        port,
        secure: process.env.SMTP_SECURE === 'true' || port === 465,
        auth: {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS,
        },
      });

      await transporter.sendMail({
        from: process.env.EMAIL_FROM || process.env.SMTP_USER,
        to: normalizedEmail,
        subject: `Volunteer Check-In Access: ${data.eventTitle}`,
        html,
      });

      return NextResponse.json({
        sent: true,
        provider: 'smtp',
        message: `Invitation email sent to ${normalizedEmail}.`,
      });
    }

    return NextResponse.json({
      sent: false,
      previewMode: true,
      message: `Volunteer added! Configure email settings in Vercel/.env.local to send invite emails automatically.`,
    });
  } catch (err) {
    console.error('send-volunteer-invite error:', err);
    return NextResponse.json(
      { sent: false, message: 'Volunteer added, but could not send invitation email.' },
      { status: 500 }
    );
  }
}
