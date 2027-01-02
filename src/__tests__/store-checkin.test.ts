import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

vi.mock('@/lib/firebase', () => ({
  isFirebaseConfigured: false,
  getFirebaseDb: () => null,
  getFirebaseAuth: () => null,
}));

import {
  createEvent,
  deleteEvent,
  getEventById,
  registerForEvent,
  lookupTicketByCode,
  checkInByTicketCode,
  listRegistrationsForEvent,
  removeRegistration,
  hasCheckInAccess,
} from '@/lib/store';
import { COVER_THEMES } from '@/lib/utils';

function createMemoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
    removeItem: (key: string) => {
      map.delete(key);
    },
    clear: () => {
      map.clear();
    },
  };
}

describe('store demo-mode event, registration, and check-in flows', () => {
  beforeEach(() => {
    const localStorage = createMemoryStorage();
    vi.stubGlobal('window', { localStorage });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('registers with bijective colon-delimited ID, rejects duplicates, and enforces capacity', async () => {
    const evt = await createEvent({
      title: 'Unit Test Summit',
      description: 'Testing registration invariants',
      category: 'Conference',
      date: '2027-04-10',
      startTime: '09:00',
      endTime: '12:00',
      venue: 'Auditorium A',
      department: 'Computer Science',
      capacity: 1,
      coverColor: COVER_THEMES[0].value,
      flyerUrl: 'https://example.com/flyer.jpg',
      status: 'published',
      organizerId: 'exec_1',
      organizerName: 'Exec Lead',
      organizerEmail: 'exec@example.edu',
      volunteerEmails: ['vol@example.edu'],
    });

    const reg = await registerForEvent({
      event: evt,
      attendeeName: 'Ama Mensah',
      attendeeEmail: 'Ama.Mensah@Student.Edu',
      contact: '024 111 2222',
      program: 'Cybersecurity',
    });

    expect(reg.id).toBe(`reg_${evt.id}:ama.mensah@student.edu`);
    expect(reg.attendeeEmail).toBe('ama.mensah@student.edu');
    expect(reg.checkedIn).toBe(false);
    expect(reg.checkedInByUid).toBeNull();

    // Duplicate email rejected (case-insensitive)
    await expect(
      registerForEvent({
        event: evt,
        attendeeName: 'Ama Again',
        attendeeEmail: 'ama.mensah@student.edu',
        contact: '024 111 2222',
        program: 'Cybersecurity',
      })
    ).rejects.toThrow(/already registered/i);

    // Capacity of 1 blocks second attendee
    await expect(
      registerForEvent({
        event: evt,
        attendeeName: 'Second Person',
        attendeeEmail: 'second@student.edu',
        contact: '024 333 4444',
        program: 'Applied Informatics',
      })
    ).rejects.toThrow(/full capacity/i);

    const refreshed = await getEventById(evt.id);
    expect(refreshed?.registeredCount).toBe(1);
  });

  it('checks in by plain code or QR JSON payload, prevents duplicates, and rejects wrong/missing events', async () => {
    const evt1 = await createEvent({
      title: 'Event One',
      description: 'First event',
      category: 'Workshop',
      date: '2027-04-11',
      startTime: '10:00',
      endTime: '12:00',
      venue: 'Lab 1',
      department: 'IT',
      capacity: 10,
      coverColor: COVER_THEMES[1].value,
      flyerUrl: 'https://example.com/1.jpg',
      status: 'published',
      organizerId: 'exec_1',
      organizerName: 'Exec',
      organizerEmail: 'exec@example.edu',
      volunteerEmails: [],
    });

    const evt2 = await createEvent({
      title: 'Event Two',
      description: 'Second event',
      category: 'Seminar',
      date: '2027-04-12',
      startTime: '14:00',
      endTime: '16:00',
      venue: 'Lab 2',
      department: 'IT',
      capacity: 10,
      coverColor: COVER_THEMES[2].value,
      flyerUrl: 'https://example.com/2.jpg',
      status: 'published',
      organizerId: 'exec_1',
      organizerName: 'Exec',
      organizerEmail: 'exec@example.edu',
      volunteerEmails: [],
    });

    const reg = await registerForEvent({
      event: evt1,
      attendeeName: 'Kwame Boateng',
      attendeeEmail: 'kwame@student.edu',
      contact: '050 999 0000',
      program: 'Diploma in IT',
    });

    // Empty / whitespace code
    expect(
      (await checkInByTicketCode({ rawCode: '   ', checkedInBy: 'vol@example.edu' })).status
    ).toBe('not_found');

    // Unknown code
    expect(
      (await checkInByTicketCode({ rawCode: 'TRQ-0000-0000', checkedInBy: 'vol@example.edu' }))
        .status
    ).toBe('not_found');

    // Wrong event selected
    const wrong = await checkInByTicketCode({
      rawCode: reg.ticketCode,
      checkedInBy: 'vol@example.edu',
      expectedEventId: evt2.id,
    });
    expect(wrong.status).toBe('wrong_event');

    // Valid check-in via lowercase QR JSON payload
    const ok = await checkInByTicketCode({
      rawCode: JSON.stringify({ ticketCode: reg.ticketCode.toLowerCase(), eventId: evt1.id }),
      checkedInBy: 'Vol@Example.Edu',
      checkedInByUid: 'vol_uid_1',
      expectedEventId: evt1.id,
    });
    expect(ok.status).toBe('success');
    expect(ok.registration?.checkedIn).toBe(true);
    expect(ok.registration?.checkedInBy).toBe('vol@example.edu');
    expect(ok.registration?.checkedInByUid).toBe('vol_uid_1');

    // Duplicate check-in prevented
    const dup = await checkInByTicketCode({
      rawCode: reg.ticketCode,
      checkedInBy: 'vol@example.edu',
      expectedEventId: evt1.id,
    });
    expect(dup.status).toBe('already_checked_in');

    // Counter incremented only once
    expect((await getEventById(evt1.id))?.checkedInCount).toBe(1);

    // Deleting event removes associated registrations
    await deleteEvent(evt1.id);
    expect(await getEventById(evt1.id)).toBeNull();
    expect(await listRegistrationsForEvent(evt1.id)).toHaveLength(0);
  });

  it('removes single pending or checked-in registrations and keeps counters and capacity accurate', async () => {
    const evt = await createEvent({
      title: 'Removal Test',
      description: 'Testing seat release',
      category: 'Seminar',
      date: '2027-04-15',
      startTime: '11:00',
      endTime: '13:00',
      venue: 'Room 101',
      department: 'Computer Science',
      capacity: 1,
      coverColor: COVER_THEMES[0].value,
      flyerUrl: 'https://example.com/flyer.jpg',
      status: 'published',
      organizerId: 'exec_1',
      organizerName: 'Exec',
      organizerEmail: 'exec@example.edu',
      volunteerEmails: [],
    });

    const reg1 = await registerForEvent({
      event: evt,
      attendeeName: 'Fake Entry',
      attendeeEmail: 'fake@example.edu',
      contact: '024 111 0000',
      program: 'Cybersecurity',
    });

    // Removing non-existent registration is a safe no-op
    expect(await removeRegistration({ eventId: evt.id, registrationId: 'missing' })).toEqual({
      deleted: false,
      wasCheckedIn: false,
    });

    // Remove pending registration -> frees seat, keeps checkedInCount at 0
    expect(await removeRegistration({ eventId: evt.id, registrationId: reg1.id })).toEqual({
      deleted: true,
      wasCheckedIn: false,
    });
    expect((await getEventById(evt.id))?.registeredCount).toBe(0);
    expect((await getEventById(evt.id))?.checkedInCount).toBe(0);

    // Same email can re-register cleanly now that the seat is open
    const reg2 = await registerForEvent({
      event: evt,
      attendeeName: 'Real Attendee',
      attendeeEmail: 'fake@example.edu',
      contact: '024 222 0000',
      program: 'Cybersecurity',
    });

    // Check in, then remove -> decrements both registeredCount and checkedInCount
    await checkInByTicketCode({
      rawCode: reg2.ticketCode,
      checkedInBy: 'exec@example.edu',
      expectedEventId: evt.id,
    });
    expect((await getEventById(evt.id))?.checkedInCount).toBe(1);

    expect(await removeRegistration({ eventId: evt.id, registrationId: reg2.id })).toEqual({
      deleted: true,
      wasCheckedIn: true,
    });
    expect((await getEventById(evt.id))?.registeredCount).toBe(0);
    expect((await getEventById(evt.id))?.checkedInCount).toBe(0);
    expect(await listRegistrationsForEvent(evt.id)).toHaveLength(0);
  });

  it('checks scanner visibility access for executives, owners, volunteers, and regular attendees', async () => {
    await createEvent({
      title: 'Access Check Event',
      description: 'Testing scanner shortcut visibility',
      category: 'Workshop',
      date: '2027-04-20',
      startTime: '09:00',
      endTime: '11:00',
      venue: 'Lab 3',
      department: 'IT',
      capacity: 30,
      coverColor: COVER_THEMES[0].value,
      flyerUrl: 'https://example.com/flyer.jpg',
      status: 'draft',
      organizerId: 'owner_uid',
      organizerName: 'Owner',
      organizerEmail: 'owner@example.edu',
      volunteerEmails: ['helper@example.edu'],
    });

    const baseUser = {
      displayName: 'Test',
      createdAt: '2027-01-01T00:00:00.000Z',
    };

    expect(
      await hasCheckInAccess({ ...baseUser, uid: 'exec_uid', email: 'exec@example.edu', role: 'executive' })
    ).toBe(true);
    expect(
      await hasCheckInAccess({ ...baseUser, uid: 'owner_uid', email: 'owner@example.edu', role: 'attendee' })
    ).toBe(true);
    expect(
      await hasCheckInAccess({ ...baseUser, uid: 'vol_uid', email: 'helper@example.edu', role: 'attendee' })
    ).toBe(true);
    expect(
      await hasCheckInAccess({ ...baseUser, uid: 'student_uid', email: 'student@example.edu', role: 'attendee' })
    ).toBe(false);
  });

  it('generates clean URL slugs without random suffixes and handles collisions cleanly', async () => {
    const baseInput = {
      title: 'Tech Girls 2027',
      description: 'Annual summit',
      category: 'Conference' as const,
      date: '2027-05-01',
      startTime: '09:00',
      endTime: '14:00',
      venue: 'Auditorium',
      department: 'ISTSA',
      capacity: 100,
      coverColor: COVER_THEMES[0].value,
      flyerUrl: 'https://example.com/flyer.jpg',
      status: 'published' as const,
      organizerId: 'owner_uid',
      organizerName: 'Owner',
      organizerEmail: 'owner@example.edu',
      volunteerEmails: [],
    };

    const first = await createEvent(baseInput);
    const second = await createEvent(baseInput);
    const third = await createEvent(baseInput);
    const fourth = await createEvent(baseInput);
    const custom = await createEvent({ ...baseInput, customSlug: 'ATU Tech Girls!' });
    const punctuationCustom = await createEvent({ ...baseInput, title: 'Data Summit', customSlug: '!!!' });

    expect(first.slug).toBe('tech-girls-2027');
    expect(second.slug).toBe('tech-girls-2027-2');
    expect(third.slug).toBe('tech-girls-2027-3');
    expect(fourth.slug).toMatch(/^tech-girls-2027-[a-z0-9]{4}$/);
    expect(custom.slug).toBe('atu-tech-girls');
    expect(punctuationCustom.slug).toBe('data-summit');
  });

  it('looks up tickets read-only for Review First mode without checking attendees in', async () => {
    const evt = await createEvent({
      title: 'Cyber Lab',
      description: 'Hands-on session',
      category: 'Workshop',
      date: '2027-06-10',
      startTime: '10:00',
      endTime: '12:00',
      venue: 'Lab 2',
      department: 'Cybersecurity',
      capacity: 50,
      coverColor: COVER_THEMES[0].value,
      flyerUrl: 'https://example.com/flyer.jpg',
      status: 'published',
      organizerId: 'owner_uid',
      organizerName: 'Owner',
      organizerEmail: 'owner@example.edu',
      volunteerEmails: [],
    });

    const reg = await registerForEvent({
      event: evt,
      attendeeName: 'Abena Osei',
      attendeeEmail: 'abena@example.edu',
      contact: '0240000000',
      program: 'Cybersecurity',
    });

    const ready = await lookupTicketByCode({
      rawCode: JSON.stringify({ ticketCode: reg.ticketCode.toLowerCase() }),
      expectedEventId: evt.id,
    });
    expect(ready.status).toBe('ready');
    expect(ready.registration?.attendeeName).toBe('Abena Osei');

    // Confirm lookup did not mutate check-in state
    const afterLookup = await listRegistrationsForEvent(evt.id);
    expect(afterLookup.find((r) => r.id === reg.id)?.checkedIn).toBe(false);
    expect((await getEventById(evt.id))?.checkedInCount).toBe(0);

    const wrongEvent = await lookupTicketByCode({
      rawCode: reg.ticketCode,
      expectedEventId: 'evt_other',
    });
    expect(wrongEvent.status).toBe('wrong_event');

    const notFound = await lookupTicketByCode({ rawCode: 'TRQ-XXXX-YYYY' });
    expect(notFound.status).toBe('not_found');

    await checkInByTicketCode({
      rawCode: reg.ticketCode,
      checkedInBy: 'vol@example.edu',
      expectedEventId: evt.id,
    });

    const already = await lookupTicketByCode({
      rawCode: reg.ticketCode,
      expectedEventId: evt.id,
    });
    expect(already.status).toBe('already_checked_in');
  });
});
