import { getAppUrl } from './mailer';

// ---------- Same-Origin Protection ----------

export function isSameOriginRequest(req: Request): boolean {
  const originHeader = req.headers.get('origin');
  const refererHeader = req.headers.get('referer');

  const allowedHosts = new Set<string>();
  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = req.headers.get('host')?.trim();
  if (forwardedHost) allowedHosts.add(forwardedHost.toLowerCase());
  if (host) allowedHosts.add(host.toLowerCase());

  const appUrl = getAppUrl();
  if (appUrl) {
    try {
      allowedHosts.add(new URL(appUrl).host.toLowerCase());
    } catch {
      // Ignore malformed env URL
    }
  }

  const candidate = originHeader || refererHeader;
  if (!candidate) {
    // Reject missing Origin/Referer in production to deter direct script spam
    return process.env.NODE_ENV !== 'production';
  }

  try {
    const candidateHost = new URL(candidate).host.toLowerCase();
    return allowedHosts.has(candidateHost);
  } catch {
    return false;
  }
}

// ---------- Client IP & Best-Effort Rate Limiting ----------

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    return forwarded.split(',')[0].trim() || 'unknown';
  }
  return req.headers.get('x-real-ip')?.trim() || 'unknown';
}

interface RateBucket {
  timestamps: number[];
}

const rateBuckets = new Map<string, RateBucket>();
const MAX_BUCKETS = 2000;

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const cutoff = now - windowMs;

  if (rateBuckets.size > MAX_BUCKETS) {
    for (const [k, bucket] of rateBuckets) {
      const kept = bucket.timestamps.filter((t) => t > cutoff);
      if (kept.length === 0) rateBuckets.delete(k);
      else bucket.timestamps = kept;
    }
  }

  const existing = rateBuckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];

  if (recent.length >= limit) {
    const oldest = recent[0];
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, { timestamps: recent });
    return { allowed: false, retryAfterSec };
  }

  recent.push(now);
  rateBuckets.set(key, { timestamps: recent });
  return { allowed: true, retryAfterSec: 0 };
}

// Guard Gmail SMTP's ~500/day free cap with a soft per-instance ceiling
export function checkDailyEmailQuota(limit = 400): { allowed: boolean; retryAfterSec: number } {
  return checkRateLimit('global:daily-email', limit, 24 * 60 * 60 * 1000);
}

export function reserveDailyEmailQuota(
  count: number,
  limit = 400
): { allowed: boolean; remaining: number; retryAfterSec: number } {
  const windowMs = 24 * 60 * 60 * 1000;
  const key = 'global:daily-email';
  const now = Date.now();
  const cutoff = now - windowMs;
  const existing = rateBuckets.get(key);
  const recent = existing ? existing.timestamps.filter((t) => t > cutoff) : [];
  const needed = Math.max(0, Math.floor(count));

  if (recent.length + needed > limit) {
    const oldest = recent[0] ?? now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    rateBuckets.set(key, { timestamps: recent });
    return {
      allowed: false,
      remaining: Math.max(0, limit - recent.length),
      retryAfterSec,
    };
  }

  for (let i = 0; i < needed; i++) {
    recent.push(now);
  }
  rateBuckets.set(key, { timestamps: recent });
  return {
    allowed: true,
    remaining: Math.max(0, limit - recent.length),
    retryAfterSec: 0,
  };
}

// ---------- Firebase Identity Toolkit & Firestore REST Verification ----------

export function isServerFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY && process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID
  );
}

export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  displayName?: string;
  idToken: string;
}

export async function verifyFirebaseIdToken(req: Request): Promise<VerifiedFirebaseUser | null> {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) return null;

  const authHeader = req.headers.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice(7).trim();
  if (!idToken) return null;

  const res = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken }),
      cache: 'no-store',
    }
  );

  if (!res.ok) return null;

  const data = (await res.json()) as {
    users?: Array<{
      localId?: string;
      email?: string;
      emailVerified?: boolean;
      displayName?: string;
    }>;
  };
  const fbUser = data.users?.[0];
  if (!fbUser?.localId || !fbUser.email || fbUser.emailVerified !== true) return null;

  return {
    uid: fbUser.localId,
    email: fbUser.email.toLowerCase(),
    displayName: fbUser.displayName,
    idToken,
  };
}

// Helpers to safely read Firestore REST API document fields
type FirestoreField = {
  stringValue?: string;
  integerValue?: string;
  doubleValue?: number;
  booleanValue?: boolean;
};

interface FirestoreDoc {
  name?: string;
  fields?: Record<string, FirestoreField>;
}

function getString(fields: Record<string, FirestoreField>, key: string): string {
  return fields[key]?.stringValue ?? '';
}

function getNumber(fields: Record<string, FirestoreField>, key: string): number {
  const f = fields[key];
  if (typeof f?.integerValue === 'string') return Number(f.integerValue);
  if (typeof f?.doubleValue === 'number') return f.doubleValue;
  return 0;
}

export interface VerifiedEventData {
  id: string;
  slug: string;
  title: string;
  description: string;
  category: string;
  department: string;
  date: string;
  startTime: string;
  endTime: string;
  venue: string;
  flyerUrl: string;
  capacity: number;
  registeredCount: number;
  status: string;
  organizerId: string;
  organizerName: string;
}

function parseEventDoc(doc: FirestoreDoc): VerifiedEventData | null {
  if (!doc.fields || !doc.name) return null;
  const f = doc.fields;
  const id = doc.name.split('/').pop() || '';
  return {
    id,
    slug: getString(f, 'slug'),
    title: getString(f, 'title'),
    description: getString(f, 'description'),
    category: getString(f, 'category'),
    department: getString(f, 'department'),
    date: getString(f, 'date'),
    startTime: getString(f, 'startTime'),
    endTime: getString(f, 'endTime'),
    venue: getString(f, 'venue'),
    flyerUrl: getString(f, 'flyerUrl'),
    capacity: getNumber(f, 'capacity'),
    registeredCount: getNumber(f, 'registeredCount'),
    status: getString(f, 'status'),
    organizerId: getString(f, 'organizerId'),
    organizerName: getString(f, 'organizerName'),
  };
}

export async function fetchPublishedEventBySlug(slug: string): Promise<VerifiedEventData | null> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return null;

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'events' }],
        where: {
          compositeFilter: {
            op: 'AND',
            filters: [
              {
                fieldFilter: {
                  field: { fieldPath: 'slug' },
                  op: 'EQUAL',
                  value: { stringValue: slug },
                },
              },
              {
                fieldFilter: {
                  field: { fieldPath: 'status' },
                  op: 'EQUAL',
                  value: { stringValue: 'published' },
                },
              },
            ],
          },
        },
        limit: 1,
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Firestore event lookup failed (${res.status})`);
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreDoc }>;
  const doc = rows.find((r) => r.document)?.document;
  if (!doc) return null;
  return parseEventDoc(doc);
}

export async function fetchEventAndCallerRole(params: {
  eventId: string;
  uid: string;
  idToken: string;
}): Promise<{ event: VerifiedEventData | null; role: string }> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return { event: null, role: 'attendee' };

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const headers = { Authorization: `Bearer ${params.idToken}` };

  const [eventRes, userRes] = await Promise.all([
    fetch(`${base}/events/${encodeURIComponent(params.eventId)}`, { headers, cache: 'no-store' }),
    fetch(`${base}/users/${encodeURIComponent(params.uid)}`, { headers, cache: 'no-store' }),
  ]);

  if (!eventRes.ok) {
    if (eventRes.status === 403 || eventRes.status === 404) {
      return { event: null, role: 'attendee' };
    }
    throw new Error(`Firestore event read failed (${eventRes.status})`);
  }

  const eventDoc = (await eventRes.json()) as FirestoreDoc;
  let role = 'attendee';
  if (userRes.ok) {
    const userDoc = (await userRes.json()) as FirestoreDoc;
    if (userDoc.fields) {
      role = getString(userDoc.fields, 'role') || 'attendee';
    }
  }

  return { event: parseEventDoc(eventDoc), role };
}

export async function isVolunteerAssignedToEvent(params: {
  eventId: string;
  volunteerEmail: string;
  idToken: string;
}): Promise<boolean> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return false;

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents`;
  const url = `${base}/events/${encodeURIComponent(params.eventId)}/volunteers/${encodeURIComponent(params.volunteerEmail.toLowerCase())}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${params.idToken}` },
    cache: 'no-store',
  });
  return res.ok;
}

export interface VerifiedRegistrationRecord {
  attendeeEmail: string;
  attendeeName: string;
  ticketCode: string;
  checkedIn: boolean;
}

export async function fetchRegistrationsForEvent(params: {
  eventId: string;
  idToken: string;
  limit?: number;
}): Promise<VerifiedRegistrationRecord[]> {
  const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;
  if (!projectId) return [];

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${params.idToken}`,
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'registrations' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'eventId' },
            op: 'EQUAL',
            value: { stringValue: params.eventId },
          },
        },
        limit: params.limit ?? 500,
      },
    }),
    cache: 'no-store',
  });

  if (!res.ok) {
    throw new Error(`Firestore registrations read failed (${res.status})`);
  }

  const rows = (await res.json()) as Array<{ document?: FirestoreDoc }>;
  const results: VerifiedRegistrationRecord[] = [];
  for (const row of rows) {
    const f = row.document?.fields;
    if (!f) continue;
    results.push({
      attendeeEmail: getString(f, 'attendeeEmail'),
      attendeeName: getString(f, 'attendeeName'),
      ticketCode: getString(f, 'ticketCode'),
      checkedIn: f.checkedIn?.booleanValue === true,
    });
  }
  return results;
}
