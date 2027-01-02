import {
  collection,
  collectionGroup,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  limit,
  increment,
  runTransaction,
  writeBatch,
  onSnapshot,
} from 'firebase/firestore';
import { getFirebaseDb, isFirebaseConfigured } from './firebase';
import {
  INITIAL_EVENTS,
  INITIAL_REGISTRATIONS,
  INITIAL_VOLUNTEERS,
  SEED_EVENTS_KEY,
  SEED_REGISTRATIONS_KEY,
  SEED_VOLUNTEERS_KEY,
} from './seed';
import type { EventVolunteer, Registration, TranquiloEvent, UserProfile } from '@/types';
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

function readLocalVolunteers(): EventVolunteer[] {
  if (!canUseStorage()) return INITIAL_VOLUNTEERS;
  const raw = window.localStorage.getItem(SEED_VOLUNTEERS_KEY);
  if (!raw) {
    window.localStorage.setItem(SEED_VOLUNTEERS_KEY, JSON.stringify(INITIAL_VOLUNTEERS));
    return INITIAL_VOLUNTEERS;
  }
  try {
    return JSON.parse(raw) as EventVolunteer[];
  } catch {
    return INITIAL_VOLUNTEERS;
  }
}

function writeLocalVolunteers(volunteers: EventVolunteer[]): void {
  if (!canUseStorage()) return;
  window.localStorage.setItem(SEED_VOLUNTEERS_KEY, JSON.stringify(volunteers));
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
    // Always initialize new accounts as 'attendee' to match Firestore rules
    const profile: UserProfile = {
      uid,
      email: normalizedEmail,
      displayName: (displayName || normalizedEmail.split('@')[0]).slice(0, 150),
      role: 'attendee',
      department: department.slice(0, 150),
      createdAt: new Date().toISOString(),
    };
    await setDoc(ref, profile);
    return profile;
  }

  return {
    uid,
    email: normalizedEmail,
    displayName: displayName || normalizedEmail.split('@')[0],
    role: 'attendee',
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
    if (user.role === 'executive') {
      const snap = await getDocs(collection(db, 'events'));
      return snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) }))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }

    const ownedSnap = await getDocs(
      query(collection(db, 'events'), where('organizerId', '==', user.uid))
    );
    const map = new Map<string, TranquiloEvent>();
    ownedSnap.docs.forEach((d) => {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<TranquiloEvent, 'id'>) });
    });

    // Lookup events where this user is assigned in the private volunteers subcollection
    try {
      const volSnap = await getDocs(
        query(collectionGroup(db, 'volunteers'), where('email', '==', email))
      );
      const volEventIds = Array.from(
        new Set(
          volSnap.docs
            .map((d) => (d.data() as EventVolunteer).eventId)
            .filter((eid) => Boolean(eid) && !map.has(eid))
        )
      );
      const volEvents = await Promise.all(volEventIds.map((eid) => getEventById(eid)));
      volEvents.forEach((evt) => {
        if (evt) map.set(evt.id, evt);
      });
    } catch (err) {
      // Unverified email/password accounts cannot query volunteers until verified
      console.warn('Could not load volunteer event assignments:', err);
    }

    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  const volEventIds = new Set(
    readLocalVolunteers()
      .filter((v) => v.email.toLowerCase() === email)
      .map((v) => v.eventId)
  );
  return readLocalEvents()
    .filter(
      (e) =>
        user.role === 'executive' ||
        e.organizerId === user.uid ||
        volEventIds.has(e.id)
    )
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface UserEventAccess {
  ownsEvent: boolean;
  isVolunteer: boolean;
}

export async function getUserEventAccess(
  user: UserProfile,
  emailVerified = true
): Promise<UserEventAccess> {
  const email = user.email.toLowerCase();
  const db = getFirebaseDb();

  if (db) {
    let ownsEvent = false;
    let isVolunteer = false;

    const ownedSnap = await getDocs(
      query(collection(db, 'events'), where('organizerId', '==', user.uid), limit(1))
    );
    ownsEvent = !ownedSnap.empty;

    if (emailVerified && email) {
      try {
        const volSnap = await getDocs(
          query(collectionGroup(db, 'volunteers'), where('email', '==', email), limit(1))
        );
        isVolunteer = !volSnap.empty;
      } catch {
        isVolunteer = false;
      }
    }

    return { ownsEvent, isVolunteer };
  }

  return {
    ownsEvent: readLocalEvents().some((e) => e.organizerId === user.uid),
    isVolunteer: readLocalVolunteers().some((v) => v.email.toLowerCase() === email),
  };
}

export async function hasCheckInAccess(
  user: UserProfile,
  emailVerified = true
): Promise<boolean> {
  if (user.role === 'executive') return true;
  const access = await getUserEventAccess(user, emailVerified);
  return access.ownsEvent || access.isVolunteer;
}

export async function getEventBySlug(slug: string): Promise<TranquiloEvent | null> {
  const db = getFirebaseDb();
  if (db) {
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
  'id' | 'slug' | 'registeredCount' | 'checkedInCount' | 'createdAt' | 'updatedAt'
> & {
  organizerEmail: string;
  volunteerEmails?: string[];
  customSlug?: string;
};

function generateSlugSuffix(): string {
  const chars = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(4);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => chars[b % chars.length]).join('');
}

async function isSlugAvailable(slug: string, organizerId: string): Promise<boolean> {
  const db = getFirebaseDb();
  if (db) {
    // Query events directly because eventSlugs/{slug} rules reject reads on non-existent docs.
    const [publishedSnap, ownSnap] = await Promise.all([
      getDocs(
        query(
          collection(db, 'events'),
          where('slug', '==', slug),
          where('status', '==', 'published'),
          limit(1)
        )
      ),
      getDocs(
        query(
          collection(db, 'events'),
          where('slug', '==', slug),
          where('organizerId', '==', organizerId),
          limit(1)
        )
      ),
    ]);
    return publishedSnap.empty && ownSnap.empty;
  }
  return !readLocalEvents().some((e) => e.slug === slug);
}

async function resolveAvailableSlug(rawBase: string, organizerId: string): Promise<string> {
  const baseSlug = slugify(rawBase) || 'event';
  const candidates = [baseSlug, `${baseSlug}-2`, `${baseSlug}-3`];
  for (const candidate of candidates) {
    if (await isSlugAvailable(candidate, organizerId)) {
      return candidate;
    }
  }
  return `${baseSlug}-${generateSlugSuffix()}`;
}

export async function createEvent(input: CreateEventInput): Promise<TranquiloEvent> {
  const id = generateId('evt');
  const preferredBase = slugify(input.customSlug?.trim() || '') || slugify(input.title) || 'event';
  let slug = await resolveAvailableSlug(preferredBase, input.organizerId);
  const now = new Date().toISOString();
  const normalizedOrganizerEmail = input.organizerEmail.trim().toLowerCase();
  const volunteerEmails = Array.from(
    new Set((input.volunteerEmails || []).map((e) => e.trim().toLowerCase()).filter(Boolean))
  );

  const event: TranquiloEvent = {
    id,
    slug,
    title: input.title,
    description: input.description,
    category: input.category,
    date: input.date,
    startTime: input.startTime,
    endTime: input.endTime,
    venue: input.venue,
    department: input.department,
    capacity: input.capacity,
    coverColor: input.coverColor,
    ...(input.flyerUrl ? { flyerUrl: input.flyerUrl } : {}),
    status: input.status,
    organizerId: input.organizerId,
    organizerName: input.organizerName,
    registeredCount: 0,
    checkedInCount: 0,
    createdAt: now,
    updatedAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    const commitEventBatch = async (targetSlug: string) => {
      const batch = writeBatch(db);
      batch.set(doc(db, 'events', id), { ...event, slug: targetSlug });
      batch.set(doc(db, 'eventSlugs', targetSlug), {
        slug: targetSlug,
        eventId: id,
        organizerId: input.organizerId,
        createdAt: now,
      });
      batch.set(doc(db, 'eventPrivate', id), {
        eventId: id,
        organizerId: input.organizerId,
        organizerEmail: normalizedOrganizerEmail,
      });
      batch.set(doc(db, 'eventState', id), {
        eventId: id,
        lastRegId: null,
        lastCheckedInRegId: null,
        updatedAt: now,
      });
      await batch.commit();
    };

    try {
      await commitEventBatch(slug);
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      // Another user's non-published event or a concurrent create may hold this slug;
      // Firestore rejects batch.set() on an existing eventSlugs doc with permission-denied or already-exists.
      if (code !== 'permission-denied' && code !== 'already-exists') {
        throw err;
      }
      slug = `${preferredBase}-${generateSlugSuffix()}`;
      event.slug = slug;
      await commitEventBatch(slug);
    }

    // Add initial volunteers into the protected subcollection after the event exists
    if (volunteerEmails.length > 0) {
      await Promise.allSettled(
        volunteerEmails.map((email) => addVolunteerToEvent(id, email, input.organizerId))
      );
    }
    return event;
  }

  writeLocalEvents([event, ...readLocalEvents()]);
  if (volunteerEmails.length > 0) {
    const existing = readLocalVolunteers();
    const added: EventVolunteer[] = volunteerEmails.map((email) => ({
      eventId: id,
      email,
      addedBy: input.organizerId,
      createdAt: now,
    }));
    writeLocalVolunteers([...added, ...existing]);
  }
  return event;
}

export async function updateEvent(
  eventId: string,
  updates: Partial<
    Omit<
      TranquiloEvent,
      'id' | 'slug' | 'organizerId' | 'registeredCount' | 'checkedInCount' | 'createdAt'
    >
  >
): Promise<TranquiloEvent | null> {
  const now = new Date().toISOString();
  const normalizedUpdates = {
    ...updates,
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
    const event = await getEventById(eventId);
    const [regsSnap, volsSnap] = await Promise.all([
      getDocs(query(collection(db, 'registrations'), where('eventId', '==', eventId))),
      getDocs(collection(db, 'events', eventId, 'volunteers')),
    ]);

    const childRefs = [
      ...regsSnap.docs.map((d) => d.ref),
      ...volsSnap.docs.map((d) => d.ref),
    ];

    // Delete child documents in chunks under Firestore's 500-op limit while events/{eventId} still exists for rule authorization
    const chunkSize = 400;
    for (let i = 0; i < childRefs.length; i += chunkSize) {
      const batch = writeBatch(db);
      childRefs.slice(i, i + chunkSize).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }

    // Atomically delete companion metadata docs and parent event together so !existsAfter(events/{eventId}) always holds
    const finalBatch = writeBatch(db);
    finalBatch.delete(doc(db, 'eventPrivate', eventId));
    finalBatch.delete(doc(db, 'eventState', eventId));
    if (event) {
      finalBatch.delete(doc(db, 'eventSlugs', event.slug));
    }
    finalBatch.delete(doc(db, 'events', eventId));
    await finalBatch.commit();
    return;
  }

  writeLocalEvents(readLocalEvents().filter((e) => e.id !== eventId));
  writeLocalVolunteers(readLocalVolunteers().filter((v) => v.eventId !== eventId));
  writeLocalRegistrations(readLocalRegistrations().filter((r) => r.eventId !== eventId));
}

// ---------- Volunteers (Protected Subcollection) ----------

export async function listVolunteersForEvent(eventId: string): Promise<EventVolunteer[]> {
  const db = getFirebaseDb();
  if (db) {
    const snap = await getDocs(collection(db, 'events', eventId, 'volunteers'));
    return snap.docs
      .map((d) => d.data() as EventVolunteer)
      .sort((a, b) => a.email.localeCompare(b.email));
  }
  return readLocalVolunteers()
    .filter((v) => v.eventId === eventId)
    .sort((a, b) => a.email.localeCompare(b.email));
}

export function subscribeToVolunteersForEvent(
  eventId: string,
  onUpdate: (volunteers: EventVolunteer[]) => void,
  onError?: (err: Error) => void
): () => void {
  const db = getFirebaseDb();
  if (db) {
    return onSnapshot(
      collection(db, 'events', eventId, 'volunteers'),
      (snap) => {
        const list = snap.docs
          .map((d) => d.data() as EventVolunteer)
          .sort((a, b) => a.email.localeCompare(b.email));
        onUpdate(list);
      },
      (err) => {
        onError?.(err);
      }
    );
  }
  onUpdate(
    readLocalVolunteers()
      .filter((v) => v.eventId === eventId)
      .sort((a, b) => a.email.localeCompare(b.email))
  );
  return () => {};
}

export async function addVolunteerToEvent(
  eventId: string,
  email: string,
  addedByUid?: string
): Promise<EventVolunteer | null> {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  const now = new Date().toISOString();
  const record: EventVolunteer = {
    eventId,
    email: normalized,
    addedBy: addedByUid || 'unknown',
    createdAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    await setDoc(doc(db, 'events', eventId, 'volunteers', normalized), record);
    return record;
  }

  const list = readLocalVolunteers();
  const exists = list.some((v) => v.eventId === eventId && v.email.toLowerCase() === normalized);
  if (!exists) {
    writeLocalVolunteers([record, ...list]);
  }
  return record;
}

export async function removeVolunteerFromEvent(eventId: string, email: string): Promise<void> {
  const normalized = email.trim().toLowerCase();
  const db = getFirebaseDb();
  if (db) {
    await deleteDoc(doc(db, 'events', eventId, 'volunteers', normalized));
    return;
  }
  writeLocalVolunteers(
    readLocalVolunteers().filter(
      (v) => !(v.eventId === eventId && v.email.toLowerCase() === normalized)
    )
  );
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
  // Strictly bijective ID: ':' is disallowed in both eventId and email, preventing cross-event collisions
  const id = `reg_${params.event.id}:${normalizedEmail}`;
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
    checkedInByUid: null,
    emailStatus: 'preview',
    createdAt: now,
  };

  const db = getFirebaseDb();
  if (db) {
    // Atomically create registration, increment registeredCount, and record lastRegId in eventState
    const batch = writeBatch(db);
    batch.set(doc(db, 'registrations', id), registration);
    batch.update(doc(db, 'events', params.event.id), {
      registeredCount: increment(1),
      updatedAt: now,
    });
    batch.update(doc(db, 'eventState', params.event.id), {
      lastRegId: id,
      updatedAt: now,
    });

    try {
      await batch.commit();
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'permission-denied' || code === 'already-exists') {
        throw new Error(
          'Could not complete registration. You may already be registered with this email, the event may be full or closed, or you may be trying to register with the host email.'
        );
      }
      throw err;
    }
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
  const events = readLocalEvents();
  const eIdx = events.findIndex((e) => e.id === params.event.id);
  if (eIdx !== -1 && events[eIdx].registeredCount >= events[eIdx].capacity) {
    throw new Error('This event has reached full capacity.');
  }

  writeLocalRegistrations([registration, ...regs]);
  if (eIdx !== -1) {
    events[eIdx] = {
      ...events[eIdx],
      registeredCount: events[eIdx].registeredCount + 1,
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

export async function removeRegistration(params: {
  eventId: string;
  registrationId: string;
}): Promise<{ deleted: boolean; wasCheckedIn: boolean }> {
  const now = new Date().toISOString();
  const db = getFirebaseDb();

  if (db) {
    const regRef = doc(db, 'registrations', params.registrationId);
    const eventRef = doc(db, 'events', params.eventId);
    const eventStateRef = doc(db, 'eventState', params.eventId);

    return runTransaction(db, async (tx) => {
      const regSnap = await tx.get(regRef);
      if (!regSnap.exists()) {
        return { deleted: false, wasCheckedIn: false };
      }
      const regData = regSnap.data() as Omit<Registration, 'id'>;
      if (regData.eventId !== params.eventId) {
        throw new Error('Registration does not belong to this event.');
      }
      const wasCheckedIn = Boolean(regData.checkedIn);
      tx.delete(regRef);
      tx.update(eventRef, {
        registeredCount: increment(-1),
        ...(wasCheckedIn ? { checkedInCount: increment(-1) } : {}),
        updatedAt: now,
      });
      tx.update(eventStateRef, {
        lastDeletedRegId: params.registrationId,
        updatedAt: now,
      });
      return { deleted: true, wasCheckedIn };
    });
  }

  const regs = readLocalRegistrations();
  const target = regs.find(
    (r) => r.id === params.registrationId && r.eventId === params.eventId
  );
  if (!target) {
    return { deleted: false, wasCheckedIn: false };
  }
  const wasCheckedIn = Boolean(target.checkedIn);
  writeLocalRegistrations(regs.filter((r) => r.id !== params.registrationId));

  const events = readLocalEvents();
  const eIdx = events.findIndex((e) => e.id === params.eventId);
  if (eIdx !== -1) {
    events[eIdx] = {
      ...events[eIdx],
      registeredCount: Math.max(0, events[eIdx].registeredCount - 1),
      checkedInCount: wasCheckedIn
        ? Math.max(0, events[eIdx].checkedInCount - 1)
        : events[eIdx].checkedInCount,
      updatedAt: now,
    };
    writeLocalEvents(events);
  }
  return { deleted: true, wasCheckedIn };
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
    // Query both by userId (works even before email verification) and by attendeeEmail (requires verified email)
    const map = new Map<string, Registration>();
    const byUidPromise = getDocs(
      query(collection(db, 'registrations'), where('userId', '==', user.uid))
    );
    const byEmailPromise = getDocs(
      query(collection(db, 'registrations'), where('attendeeEmail', '==', email))
    );
    const [byUid, byEmail] = await Promise.allSettled([byUidPromise, byEmailPromise]);
    if (byUid.status === 'fulfilled') {
      byUid.value.docs.forEach((d) =>
        map.set(d.id, { id: d.id, ...(d.data() as Omit<Registration, 'id'>) })
      );
    }
    if (byEmail.status === 'fulfilled') {
      byEmail.value.docs.forEach((d) =>
        map.set(d.id, { id: d.id, ...(d.data() as Omit<Registration, 'id'>) })
      );
    }
    return Array.from(map.values()).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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

export interface TicketLookupResult {
  status: 'ready' | 'already_checked_in' | 'not_found' | 'wrong_event';
  message: string;
  ticketCode?: string;
  registration?: Registration;
}

function parseRawTicketCode(rawCode: string): string {
  let ticketCode = rawCode.trim().toUpperCase();
  try {
    const parsed = JSON.parse(rawCode);
    if (parsed && typeof parsed.ticketCode === 'string') {
      ticketCode = parsed.ticketCode.trim().toUpperCase();
    }
  } catch {
    // Plain ticket code string — keep as-is
  }
  return ticketCode;
}

export async function lookupTicketByCode(params: {
  rawCode: string;
  expectedEventId?: string;
  allowedEventIds?: string[];
}): Promise<TicketLookupResult> {
  const ticketCode = parseRawTicketCode(params.rawCode);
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
      return {
        status: 'not_found',
        ticketCode,
        message: 'No hosted or assigned events available for check-in. Verify your email or select an event first.',
      };
    }
  } else {
    registration =
      readLocalRegistrations().find((r) => r.ticketCode.toUpperCase() === ticketCode) ?? null;
  }

  if (!registration) {
    return {
      status: 'not_found',
      ticketCode,
      message: `No registration found for code ${ticketCode}.`,
    };
  }

  if (params.expectedEventId && registration.eventId !== params.expectedEventId) {
    return {
      status: 'wrong_event',
      ticketCode,
      message: `This ticket is for "${registration.eventTitle}", not the selected event.`,
      registration,
    };
  }

  if (registration.checkedIn) {
    return {
      status: 'already_checked_in',
      ticketCode,
      message: `${registration.attendeeName} was already checked in.`,
      registration,
    };
  }

  return {
    status: 'ready',
    ticketCode,
    message: `Ticket verified for ${registration.attendeeName}. Confirm to complete check-in.`,
    registration,
  };
}

export async function checkInByTicketCode(params: {
  rawCode: string;
  checkedInBy: string;
  checkedInByUid?: string;
  expectedEventId?: string;
  allowedEventIds?: string[];
}): Promise<CheckInResult> {
  const lookup = await lookupTicketByCode(params);
  if (lookup.status !== 'ready' || !lookup.registration) {
    return {
      status: lookup.status === 'ready' ? 'not_found' : lookup.status,
      message: lookup.message,
      ...(lookup.registration ? { registration: lookup.registration } : {}),
    };
  }

  const registration = lookup.registration;
  const ticketCode = lookup.ticketCode || registration.ticketCode;
  const db = getFirebaseDb();

  const now = new Date().toISOString();
  const checkedInBy = params.checkedInBy.trim().toLowerCase();
  const checkedInByUid = params.checkedInByUid || 'unknown';
  const updated: Registration = {
    ...registration,
    checkedIn: true,
    checkedInAt: now,
    checkedInBy,
    checkedInByUid,
  };

  if (db) {
    const regRef = doc(db, 'registrations', registration.id);
    const eventRef = doc(db, 'events', registration.eventId);
    const eventStateRef = doc(db, 'eventState', registration.eventId);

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
        checkedInBy,
        checkedInByUid,
      });
      tx.update(eventRef, {
        checkedInCount: increment(1),
        updatedAt: now,
      });
      tx.update(eventStateRef, {
        lastCheckedInRegId: freshReg.id,
        updatedAt: now,
      });
      return {
        status: 'success' as const,
        message: `${freshReg.attendeeName} checked in successfully!`,
        registration: {
          ...freshReg,
          checkedIn: true,
          checkedInAt: now,
          checkedInBy,
          checkedInByUid,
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
