import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  increment,
  runTransaction,
  onSnapshot,
} from 'firebase/firestore';
import { getFirebaseDb, isFirebaseConfigured } from './firebase';
import {
  INITIAL_EVENTS,
  INITIAL_REGISTRATIONS,
  SEED_EVENTS_KEY,
  SEED_REGISTRATIONS_KEY,
} from './seed';
import type { TranquiloEvent, Registration, UserProfile } from '@/types';
import { generateId, generateTicketCode, slugify } from './utils';

// ---------- Local Preview Storage Helpers ----------

function canUseStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function readLocalEvents(): TranquiloEvent[] {
  if (!canUseStorage()) return INITIAL_EVENTS;
  const raw = window.localStorage.getItem(SEED_EVENTS_KEY);
  if (!raw) {
    window.localStorage.setItem(SEED_EVENTS_KEY, JSON.stringify(INITIAL_EVENTS));
    return INITIAL_EVENTS;
  }
  try {
    return JSON.parse(raw) as TranquiloEvent[];
  } catch {
    return INITIAL_EVENTS;
  }
}

function writeLocalEvents(events: TranquiloEvent[]): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(SEED_EVENTS_KEY, JSON.stringify(events));
}

function readLocalRegistrations(): Registration[] {
  if (!canUseStorage()) return INITIAL_REGISTRATIONS;
  const raw = window.localStorage.getItem(SEED_REGISTRATIONS_KEY);
  if (!raw) {
    window.localStorage.setItem(SEED_REGISTRATIONS_KEY, JSON.stringify(INITIAL_REGISTRATIONS));
    return INITIAL_REGISTRATIONS;
  }
  try {
    return JSON.parse(raw) as Registration[];
  } catch {
    return INITIAL_REGISTRATIONS;
  }
}

function writeLocalRegistrations(registrations: Registration[]): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(SEED_REGISTRATIONS_KEY, JSON.stringify(registrations));
}

// ---------- User Profile ----------

export async function getOrCreateUserProfile(
  uid: string,
  email: string,
  displayName: string,
  preferredRole: UserProfile['role'] = 'attendee',
  department = ''
): Promise<UserProfile> {
  const normalizedEmail = email.trim().toLowerCase();
  const db = getFirebaseDb();

  if (db) {
    const ref = doc(db, 'users', uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid,
      email: normalizedEmail,
      displayName: displayName || normalizedEmail.split('@')[0],
      role: preferredRole,
      department,
      createdAt: new Date().toISOString(),
    };
    await setDoc(ref, profile);
    return profile;
  }

  return {
    uid,
    email: normalizedEmail,
    displayName: displayName || normalizedEmail.split('@')[0],
    role: preferredRole,
    department,
    createdAt: new Date().toISOString(),
  };
}

// ---------- Events ----------

export async function listPublishedEvents(): Promise<TranquiloEvent[]> {
  const db = getFirebaseDb();
  if (db) {
    const q = query(collection(db, 'events'), where('status', '==', 'published'));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) }))
      .sort((a, b) => a.date.localeCompare(b.date));
  }
  return readLocalEvents()
    .filter((e) => e.status === 'published')
    .sort((a, b) => a.date.localeCompare(b.date));
}

export async function listManagedEvents(user: UserProfile): Promise<TranquiloEvent[]> {
  const email = user.email.toLowerCase();
  const db = getFirebaseDb();
  if (db) {
    // Executives see all events; others see events they organize or volunteer for
    if (user.role === 'executive') {
      const snap = await getDocs(collection(db, 'events'));
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
    const ownedSnap = await getDocs(
      query(collection(db, 'events'), where('organizerId', '==', user.uid))
    );
    const volSnap = await getDocs(
      query(collection(db, 'events'), where('volunteerEmails', 'array-contains', email))
    );
    const map = new Map<string, TranquiloEvent>();
    [...ownedSnap.docs, ...volSnap.docs].forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) });
    });
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return readLocalEvents()
    .filter(
      (e) =>
        user.role === 'executive' ||
        e.organizerId === user.uid ||
        e.volunteerEmails.map((v) => v.toLowerCase()).includes(email)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function getEventBySlug(slug: string): Promise<TranquiloEvent | null> {
  const db = getFirebaseDb();
  if (db) {
    // Must filter by status == 'published' so unauthenticated attendees pass Firestore security rules
    const q = query(
      collection(db, 'events'),
      where('slug', '==', slug),
      where('status', '==', 'published')
    );
    const snap = await getDocs(q);
    if (snap.empty) return null;
    const d = snap.docs[0];
    return { id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) };
  }
  return readLocalEvents().find((e) => e.slug === slug) ?? null;
}

export async function getEventById(id: string): Promise<TranquiloEvent | null> {
  const db = getFirebaseDb();
  if (db) {
    const snap = await getDoc(doc(db, 'events', id));
    if (!snap.exists()) return null;
    return { id: snap.id, ...(snap.data() as Omit<TranquiloEvent, 'id'>) };
  }
  return readLocalEvents().find((e) => e.id === id) ?? null;
}

export function subscribeToEvent(
  eventId: string,
  onUpdate: (event: TranquiloEvent | null) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  if (db) {
    return onSnapshot(
      doc(db, 'events', eventId),
      (snap) => {
        if (!snap.exists()) {
          onUpdate(null);
          return;
        }
        onUpdate({ id: snap.id, ...(snap.data() as Omit<TranquiloEvent, 'id'>) });
      },
      (err) => {
        onError?.(err);
      }
    );
  }
  onUpdate(readLocalEvents().find((e) => e.id === eventId) ?? null);
  return () => {};
}

export type CreateEventInput = Omit<
  TranquiloEvent,
  | 'id'
  | 'slug'
  | 'registeredCount'
  | 'checkedInCount'
  | 'createdAt'
  | 'updatedAt'
>;

export async function createEvent(input: CreateEventInput): Promise<TranquiloEvent> {
  const id = generateId('evt');
  const baseSlug = slugify(input.title) || 'event';
  const slug = `${baseSlug}-${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const event: TranquiloEvent = {
    ...input,
    id,
    slug,
    volunteerEmails: Array.from(
      new Set(input.volunteerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
    ),
    registeredCount: 0,
    checkedInCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    await setDoc(doc(db, 'events', id), event);
    return event;
  }

  const events = readLocalEvents();
  writeLocalEvents([event, ...events]);
  return event;
}

export async function updateEvent(
  eventId: string,
  updates: Partial<Omit<TranquiloEvent, 'id' | 'createdAt'>>
): Promise<TranquiloEvent | null> {
  const now = new Date().toISOString();
  const normalizedUpdates = {
    ...updates,
    ...(updates.volunteerEmails
      ? {
          volunteerEmails: Array.from(
            new Set(updates.volunteerEmails.map((e) => e.trim().toLowerCase()).filter(Boolean))
          ),
        }
      : {}),
    updatedAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    await updateDoc(doc(db, 'events', eventId), normalizedUpdates);
    return getEventById(eventId);
  }

  const events = readLocalEvents();
  const idx = events.findIndex((e) => e.id === eventId);
  if (idx === -1) return null;
  events[idx] = { ...events[idx], ...normalizedUpdates };
  writeLocalEvents(events);
  return events[idx];
}

export async function deleteEvent(eventId: string): Promise<void> {
  const db = getFirebaseDb();
  if (db) {
    await deleteDoc(doc(db, 'events', eventId));
    return;
  }
  const events = readLocalEvents().filter((e) => e.id !== eventId);
  writeLocalEvents(events);
  const regs = readLocalRegistrations().filter((r) => r.eventId !== eventId);
  writeLocalRegistrations(regs);
}

// ---------- Volunteers ----------

export async function addVolunteerToEvent(
  eventId: string,
  email: string
): Promise<TranquiloEvent | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const event = await getEventById(eventId);
  if (!event) return null;
  if (event.volunteerEmails.includes(normalized)) return event;
  return updateEvent(eventId, {
    volunteerEmails: [...event.volunteerEmails, normalized],
  });
}

export async function removeVolunteerFromEvent(
  eventId: string,
  email: string
): Promise<TranquiloEvent | null> {
  const normalized = email.trim().toLowerCase();
  const event = await getEventById(eventId);
  if (!event) return null;
  return updateEvent(eventId, {
    volunteerEmails: event.volunteerEmails.filter((v) => v.toLowerCase() !== normalized),
  });
}

// ---------- Registrations & Tickets ----------

export async function registerForEvent(params: {
  event: TranquiloEvent;
  attendeeName: string;
  attendeeEmail: string;
  contact: string;
  program: string;
  userId?: string | null;
}): Promise<Registration> {
  const normalizedEmail = params.attendeeEmail.trim().toLowerCase();
  const safeEmail = normalizedEmail.replace(/[^a-z0-9]/g, '_');
  const id = `reg_${params.event.id}_${safeEmail}`;
  const ticketCode = generateTicketCode();
  const now = new Date().toISOString();

  const registration: Registration = {
    id,
    eventId: params.event.id,
    eventSlug: params.event.slug,
    eventTitle: params.event.title,
    eventDate: params.event.date,
    eventStartTime: params.event.startTime,
    eventVenue: params.event.venue,
    attendeeName: params.attendeeName.trim(),
    attendeeEmail: normalizedEmail,
    contact: params.contact.trim(),
    program: params.program.trim(),
    userId: params.userId ?? null,
    ticketCode,
    checkedIn: false,
    checkedInAt: null,
    checkedInBy: null,
    emailStatus: 'preview',
    createdAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    try {
      await setDoc(doc(db, 'registrations', id), registration);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied' || code === 'already-exists') {
        throw new Error(
          'This email address is already registered for this event. Check your inbox or My Tickets for your QR pass.'
        );
      }
      throw err;
    }
    await updateDoc(doc(db, 'events', params.event.id), {
      registeredCount: increment(1),
      updatedAt: now,
    });
    return registration;
  }

  const regs = readLocalRegistrations();
  const alreadyExists = regs.some(
    (r) => r.eventId === params.event.id && r.attendeeEmail.toLowerCase() === normalizedEmail
  );
  if (alreadyExists) {
    throw new Error(
      'This email address is already registered for this event. Check your inbox or My Tickets for your QR pass.'
    );
  }
  writeLocalRegistrations([registration, ...regs]);

  const events = readLocalEvents();
  const idx = events.findIndex((e) => e.id === params.event.id);
  if (idx !== -1) {
    events[idx] = {
      ...events[idx],
      registeredCount: events[idx].registeredCount + 1,
      updatedAt: now,
    };
    writeLocalEvents(events);
  }
  return registration;
}

export async function updateRegistrationEmailStatus(
  registrationId: string,
  emailStatus: Registration['emailStatus']
): Promise<void> {
  const db = getFirebaseDb();
  if (db) {
    await updateDoc(doc(db, 'registrations', registrationId), { emailStatus });
    return;
  }
  const regs = readLocalRegistrations();
  const idx = regs.findIndex((r) => r.id === registrationId);
  if (idx !== -1) {
    regs[idx] = { ...regs[idx], emailStatus };
    writeLocalRegistrations(regs);
  }
}

export async function listRegistrationsForEvent(eventId: string): Promise<Registration[]> {
  const db = getFirebaseDb();
  if (db) {
    const q = query(collection(db, 'registrations'), where('eventId', '==', eventId));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return readLocalRegistrations()
    .filter((r) => r.eventId === eventId)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export function subscribeToRegistrationsForEvent(
  eventId: string,
  onUpdate: (registrations: Registration[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  if (db) {
    const q = query(collection(db, 'registrations'), where('eventId', '==', eventId));
    return onSnapshot(
      q,
      (snap) => {
        const rows = snap.docs
          .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        onUpdate(rows);
      },
      (err) => {
        onError?.(err);
      }
    );
  }
  onUpdate(
    readLocalRegistrations()
      .filter((r) => r.eventId === eventId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  );
  return () => {};
}

export async function listMyTickets(user: UserProfile): Promise<Registration[]> {
  const email = user.email.toLowerCase();
  const db = getFirebaseDb();
  if (db) {
    const q = query(collection(db, 'registrations'), where('attendeeEmail', '==', email));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<Registration, 'id'>) }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }
  return readLocalRegistrations()
    .filter((r) => r.userId === user.uid || r.attendeeEmail.toLowerCase() === email)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function listAllDemoTickets(): Promise<Registration[]> {
  if (isFirebaseConfigured) return [];
  return readLocalRegistrations().sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface CheckInResult {
  status: 'success' | 'already_checked_in' | 'not_found' | 'wrong_event';
  message: string;
  registration?: Registration;
}

export async function checkInByTicketCode(params: {
  rawCode: string;
  checkedInBy: string;
  expectedEventId?: string;
  allowedEventIds?: string[];
}): Promise<CheckInResult> {
  // Support scanning either plain ticket code OR JSON payload embedded in QR
  let ticketCode = params.rawCode.trim().toUpperCase();
  try {
    const parsed = JSON.parse(params.rawCode);
    if (parsed && typeof parsed.ticketCode === 'string') {
      ticketCode = parsed.ticketCode.trim().toUpperCase();
    }
  } catch {
    // Plain ticket code string — keep as-is
  }

  if (!ticketCode) {
    return { status: 'not_found', message: 'Empty or unreadable ticket code.' };
  }

  const db = getFirebaseDb();
  let registration: Registration | null = null;

  if (db) {
    const eventIdsToSearch = params.expectedEventId
      ? [params.expectedEventId]
      : params.allowedEventIds?.length
        ? params.allowedEventIds
        : [];

    if (eventIdsToSearch.length > 0) {
      // Query all allowed events in parallel so Firestore rules can verify access quickly
      const snaps = await Promise.all(
        eventIdsToSearch.map((evtId) =>
          getDocs(
            query(
              collection(db, 'registrations'),
              where('eventId', '==', evtId),
              where('ticketCode', '==', ticketCode)
            )
          )
        )
      );
      const matchSnap = snaps.find((s) => !s.empty);
      if (matchSnap) {
        const d = matchSnap.docs[0];
        registration = { id: d.id, ...(d.data() as Omit<Registration, 'id'>) };
      }
    } else {
      const q = query(collection(db, 'registrations'), where('ticketCode', '==', ticketCode));
      const snap = await getDocs(q);
      if (!snap.empty) {
        const d = snap.docs[0];
        registration = { id: d.id, ...(d.data() as Omit<Registration, 'id'>) };
      }
    }
  } else {
    registration =
      readLocalRegistrations().find((r) => r.ticketCode.toUpperCase() === ticketCode) ?? null;
  }

  if (!registration) {
    return {
      status: 'not_found',
      message: `No registration found for code ${ticketCode}.`,
    };
  }

  if (params.expectedEventId && registration.eventId !== params.expectedEventId) {
    return {
      status: 'wrong_event',
      message: `This ticket is for "${registration.eventTitle}", not the selected event.`,
      registration,
    };
  }

  if (registration.checkedIn) {
    return {
      status: 'already_checked_in',
      message: `${registration.attendeeName} was already checked in.`,
      registration,
    };
  }

  const now = new Date().toISOString();
  const updated: Registration = {
    ...registration,
    checkedIn: true,
    checkedInAt: now,
    checkedInBy: params.checkedInBy,
  };

  if (db) {
    const regRef = doc(db, 'registrations', registration.id);
    const eventRef = doc(db, 'events', registration.eventId);

    const txResult = await runTransaction(db, async (tx) => {
      const freshSnap = await tx.get(regRef);
      if (!freshSnap.exists()) {
        return {
          status: 'not_found' as const,
          message: `No registration found for code ${ticketCode}.`,
        };
      }
      const freshReg = { id: freshSnap.id, ...(freshSnap.data() as Omit<Registration, 'id'>) };
      if (freshReg.checkedIn) {
        return {
          status: 'already_checked_in' as const,
          message: `${freshReg.attendeeName} was already checked in.`,
          registration: freshReg,
        };
      }
      tx.update(regRef, {
        checkedIn: true,
        checkedInAt: now,
        checkedInBy: params.checkedInBy,
      });
      tx.update(eventRef, {
        checkedInCount: increment(1),
        updatedAt: now,
      });
      return {
        status: 'success' as const,
        message: `${freshReg.attendeeName} checked in successfully!`,
        registration: {
          ...freshReg,
          checkedIn: true,
          checkedInAt: now,
          checkedInBy: params.checkedInBy,
        },
      };
    });

    return txResult;
  } else {
    const regs = readLocalRegistrations();
    const rIdx = regs.findIndex((r) => r.id === registration!.id);
    if (rIdx !== -1) {
      regs[rIdx] = updated;
      writeLocalRegistrations(regs);
    }
    const events = readLocalEvents();
    const eIdx = events.findIndex((e) => e.id === registration!.eventId);
    if (eIdx !== -1) {
      events[eIdx] = {
        ...events[eIdx],
        checkedInCount: events[eIdx].checkedInCount + 1,
        updatedAt: now,
      };
      writeLocalEvents(events);
    }
  }

  return {
    status: 'success',
    message: `${registration.attendeeName} checked in successfully!`,
    registration: updated,
  };
}

export function canUserCheckInEvent(user: UserProfile | null, event: TranquiloEvent): boolean {
  if (!user) return false;
  if (user.role === 'executive') return true;
  if (event.organizerId === user.uid) return true;
  return event.volunteerEmails.map((e) => e.toLowerCase()).includes(user.email.toLowerCase());
}
