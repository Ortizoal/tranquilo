import { Resend } from 'resend';
import nodemailer, { type Transporter } from 'nodemailer';

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export function getAppUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_APP_URL || '').trim().replace(/\/$/, '');
  if (!raw) return '';
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    return '';
  }
  return '';
}

export interface EmailAttachment {
  filename: string;
  content: Buffer;
  contentId?: string;
  contentType?: string;
}

export interface SendEmailInput {
  to: string;
  subject: string;
  html: string;
  attachments?: EmailAttachment[];
}

export interface SendEmailResult {
  sent: boolean;
  provider?: 'resend' | 'smtp';
  previewMode?: boolean;
  errorMessage?: string;
}

// Reuse SMTP transporter across warm serverless invocations
let cachedTransporter: { key: string; transporter: Transporter } | null = null;

function getSmtpTransporter(): Transporter | null {
  const host = process.env.SMTP_HOST?.trim();
  const user = process.env.SMTP_USER?.trim();
  const pass = process.env.SMTP_PASS;
  if (!host || !user || !pass) return null;

  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === 'true' || port === 465;
  const cacheKey = `${host}:${port}:${secure}:${user}`;

  if (cachedTransporter && cachedTransporter.key === cacheKey) {
    return cachedTransporter.transporter;
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });

  cachedTransporter = { key: cacheKey, transporter };
  return transporter;
}

export async function sendEmail(input: SendEmailInput): Promise<SendEmailResult> {
  // Provider 1: Resend
  if (process.env.RESEND_API_KEY) {
    const resend = new Resend(process.env.RESEND_API_KEY);
    const from = process.env.EMAIL_FROM || 'Tranquilo Events <onboarding@resend.dev>';
    const { error } = await resend.emails.send({
      from,
      to: input.to,
      subject: input.subject,
      html: input.html,
      ...(input.attachments?.length
        ? {
            attachments: input.attachments.map((att) => ({
              filename: att.filename,
              content: att.content,
              ...(att.contentId ? { contentId: att.contentId } : {}),
              ...(att.contentType ? { contentType: att.contentType } : {}),
            })),
          }
        : {}),
    });

    if (error) {
      console.error('Resend send error:', error);
      return {
        sent: false,
        provider: 'resend',
        errorMessage: error.message,
      };
    }

    return { sent: true, provider: 'resend' };
  }

  // Provider 2: SMTP (Gmail App Password, Outlook, Brevo, etc.)
  const transporter = getSmtpTransporter();
  if (transporter) {
    await transporter.sendMail({
      from: process.env.EMAIL_FROM || process.env.SMTP_USER,
      to: input.to,
      subject: input.subject,
      html: input.html,
      ...(input.attachments?.length
        ? {
            attachments: input.attachments.map((att) => ({
              filename: att.filename,
              content: att.content,
              ...(att.contentId ? { cid: att.contentId } : {}),
              ...(att.contentType ? { contentType: att.contentType } : {}),
            })),
          }
        : {}),
    });

    return { sent: true, provider: 'smtp' };
  }

  return { sent: false, previewMode: true };
}
