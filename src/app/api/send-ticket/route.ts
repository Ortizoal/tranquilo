import { NextResponse } from 'next/server';
import QRCode from 'qrcode';
import { Resend } from 'resend';
import nodemailer from 'nodemailer';
import { z } from 'zod';

const payloadSchema = z.object({
  attendeeName: z.string().min(1).max(150),
  attendeeEmail: z.string().email(),
  eventTitle: z.string().min(1).max(200),
  eventDate: z.string().min(1),
  eventStartTime: z.string().min(1),
  eventVenue: z.string().min(1),
  eventSlug: z.string().min(1),
  ticketCode: z.string().min(4).max(64),
  contact: z.string().max(40).optional(),
  program: z.string().max(120).optional(),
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
        { sent: false, message: 'Invalid registration details.', issues: parsed.error.issues },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const qrPayload = JSON.stringify({
      app: 'tranquilo',
      ticketCode: data.ticketCode,
      eventSlug: data.eventSlug,
      email: data.attendeeEmail.toLowerCase(),
    });

    const qrBuffer = await QRCode.toBuffer(qrPayload, {
      width: 360,
      margin: 2,
      color: { dark: '#0f172a', light: '#ffffff' },
    });
    const qrDataUrl = `data:image/png;base64,${qrBuffer.toString('base64')}`;

    const appUrl = (process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '');
    const eventUrl = appUrl ? `${appUrl}/e/${data.eventSlug}` : '';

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
                  Your seat is confirmed for <strong>${escapeHtml(data.eventTitle)}</strong>. Present the QR code below at the venue so our team can check you in.
                </p>

                <div style="background:#f1f5f9;border-radius:12px;padding:16px 20px;margin-bottom:24px;">
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Date:</strong> ${escapeHtml(data.eventDate)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Time:</strong> ${escapeHtml(data.eventStartTime)}</p>
                  <p style="margin:0 0 6px;font-size:14px;"><strong>Venue:</strong> ${escapeHtml(data.eventVenue)}</p>
                  ${data.contact ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Contact:</strong> ${escapeHtml(data.contact)}</p>` : ''}
                  ${data.program ? `<p style="margin:0 0 6px;font-size:14px;"><strong>Class / Program:</strong> ${escapeHtml(data.program)}</p>` : ''}
                  <p style="margin:8px 0 0;font-size:13px;color:#0f766e;"><strong>Ticket Code:</strong> <span style="font-family:monospace;font-size:15px;">${escapeHtml(data.ticketCode)}</span></p>
                </div>

                <div style="text-align:center;padding:20px;border:1px dashed #cbd5e1;border-radius:12px;background:#ffffff;">
                  <img src="cid:tranquilo-qr-ticket" alt="QR Code Ticket ${escapeHtml(data.ticketCode)}" width="220" height="220" style="display:block;margin:0 auto;border-radius:8px;" />
                  <p style="margin:12px 0 0;font-size:12px;color:#64748b;">Scan this QR code at the event check-in desk</p>
                </div>

                ${eventUrl ? `<p style="margin:24px 0 0;text-align:center;"><a href="${escapeHtml(eventUrl)}" style="display:inline-block;padding:10px 20px;background:#0f766e;color:#ffffff;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">View Event Details</a></p>` : ''}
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

    // Provider 1: Resend (Recommended for Vercel)
    if (process.env.RESEND_API_KEY) {
      const resend = new Resend(process.env.RESEND_API_KEY);
      const from = process.env.EMAIL_FROM || 'Tranquilo Events <onboarding@resend.dev>';
      const { error } = await resend.emails.send({
        from,
        to: data.attendeeEmail,
        subject: `Your Ticket: ${data.eventTitle} (${data.ticketCode})`,
        html,
        attachments: [
          {
            filename: `tranquilo-ticket-${data.ticketCode}.png`,
            content: qrBuffer,
            contentId: 'tranquilo-qr-ticket',
          },
        ],
      });

      if (error) {
        console.error('Resend send error:', error);
        return NextResponse.json({
          sent: false,
          provider: 'resend',
          message: `Ticket generated, but email delivery failed: ${error.message}`,
          qrDataUrl,
        });
      }

      return NextResponse.json({
        sent: true,
        provider: 'resend',
        message: `Confirmation email with QR ticket sent to ${data.attendeeEmail}.`,
        qrDataUrl,
      });
    }

    // Provider 2: SMTP (Nodemailer)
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
        to: data.attendeeEmail,
        subject: `Your Ticket: ${data.eventTitle} (${data.ticketCode})`,
        html,
        attachments: [
          {
            filename: `tranquilo-ticket-${data.ticketCode}.png`,
            content: qrBuffer,
            cid: 'tranquilo-qr-ticket',
          },
        ],
      });

      return NextResponse.json({
        sent: true,
        provider: 'smtp',
        message: `Confirmation email with QR ticket sent to ${data.attendeeEmail}.`,
        qrDataUrl,
      });
    }

    // Preview mode when no email provider env vars are configured yet
    return NextResponse.json({
      sent: false,
      previewMode: true,
      message:
        'Ticket generated! Configure RESEND_API_KEY or SMTP_* in Vercel/.env.local to send confirmation emails automatically.',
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
