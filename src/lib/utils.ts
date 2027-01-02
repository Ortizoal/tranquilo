import type { EventCategory } from '@/types';

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 60)
    .replace(/^-+|-+$/g, '');
}

export function generateTicketCode(): string {
  // 32-character alphabet (no I/O/0/1) allows unbiased indexing via & 31
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const block = (len: number) => {
    const bytes = new Uint8Array(len);
    globalThis.crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => chars[b & 31]).join('');
  };
  return `TRQ-${block(4)}-${block(4)}`;
}

export function generateId(prefix = 'id'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  }
  return `${prefix}_${Math.random().toString(36).slice(2, 14)}`;
}

export function formatEventDate(dateStr: string): string {
  if (!dateStr) return '';
  const [year, month, day] = dateStr.split('-').map(Number);
  if (!year || !month || !day) return dateStr;
  const date = new Date(year, month - 1, day);
  return date.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

export function formatTime(timeStr: string): string {
  if (!timeStr) return '';
  const [h, m] = timeStr.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const period = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 || 12;
  return `${hour}:${String(m).padStart(2, '0')} ${period}`;
}

export function getShareableUrl(slug: string): string {
  if (typeof window !== 'undefined') {
    return `${window.location.origin}/e/${slug}`;
  }
  const base = process.env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000';
  return `${base.replace(/\/$/, '')}/e/${slug}`;
}

export function getNextCloneDate(sourceDate: string, now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const formatLocal = (d: Date) =>
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  const todayStr = formatLocal(now);
  if (/^\d{4}-\d{2}-\d{2}$/.test(sourceDate) && sourceDate > todayStr) {
    return sourceDate;
  }
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return formatLocal(tomorrow);
}

export const COVER_THEMES = [
  { id: 'teal', label: 'Calm Teal', value: 'from-teal-600 via-emerald-600 to-cyan-700' },
  { id: 'indigo', label: 'Deep Indigo', value: 'from-indigo-600 via-blue-600 to-violet-700' },
  { id: 'amber', label: 'Warm Sunset', value: 'from-amber-500 via-orange-500 to-rose-600' },
  { id: 'slate', label: 'Modern Slate', value: 'from-slate-700 via-slate-800 to-zinc-900' },
  { id: 'emerald', label: 'Forest Mint', value: 'from-emerald-600 via-teal-600 to-green-700' },
  { id: 'rose', label: 'Soft Berry', value: 'from-rose-500 via-pink-600 to-fuchsia-700' },
] as const;

export const EVENT_CATEGORIES: EventCategory[] = [
  'Conference',
  'Workshop',
  'Seminar',
  'General Meeting',
  'Social',
  'Hackathon',
  'Orientation',
  'Other',
];

export const PROGRAM_SUGGESTIONS = [
  'Cybersecurity',
  'Applied Informatics',
  'Diploma in IT',
  'Computer Science',
  'Software Engineering',
  'Information Technology',
  'Data Science',
  'Networking & Telecom',
] as const;

export async function compressImageToDataUrl(
  file: File,
  maxWidth = 1200,
  quality = 0.8
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the selected image file.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Selected file is not a valid image.'));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const width = Math.round(img.width * scale);
        const height = Math.round(img.height * scale);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export function exportAttendeesCsv(
  eventTitle: string,
  rows: Array<{
    attendeeName: string;
    attendeeEmail: string;
    contact?: string;
    program?: string;
    ticketCode: string;
    checkedIn: boolean;
    checkedInAt: string | null;
    checkedInBy: string | null;
    createdAt: string;
  }>
) {
  const header = [
    'Name',
    'Email',
    'Contact',
    'Class / Program',
    'Ticket Code',
    'Checked In',
    'Checked In At',
    'Checked In By',
    'Registered At',
  ];
  const escape = (val: string | undefined | null) => {
    const str = String(val ?? '');
    return `"${str.replace(/"/g, '""')}"`;
  };
  const lines = [
    header.join(','),
    ...rows.map((r) =>
      [
        escape(r.attendeeName),
        escape(r.attendeeEmail),
        escape(r.contact),
        escape(r.program),
        escape(r.ticketCode),
        escape(r.checkedIn ? 'Yes' : 'No'),
        escape(r.checkedInAt),
        escape(r.checkedInBy),
        escape(r.createdAt),
      ].join(',')
    ),
  ];
  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${slugify(eventTitle) || 'event'}-attendees.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
