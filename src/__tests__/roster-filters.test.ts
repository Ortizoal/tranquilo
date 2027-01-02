import { describe, it, expect } from 'vitest';
import type { Registration } from '@/types';
import {
  filterAndSortRoster,
  getInitials,
  getLetterStats,
  getNameInitialLetter,
  getProgramStats,
} from '@/lib/roster-filters';

function makeReg(overrides: Partial<Registration> & { id: string; attendeeName: string }): Registration {
  return {
    eventId: 'evt_1',
    eventSlug: 'evt-1',
    eventTitle: 'Tech Conf',
    eventDate: '2027-03-12',
    eventStartTime: '09:00',
    eventVenue: 'Main Hall',
    attendeeEmail: `${overrides.id}@student.edu`,
    contact: '024 000 0000',
    program: 'Cybersecurity',
    userId: null,
    ticketCode: 'TRQ-AAAA-BBBB',
    checkedIn: false,
    checkedInAt: null,
    checkedInBy: null,
    checkedInByUid: null,
    emailStatus: 'sent',
    createdAt: '2027-01-01T10:00:00.000Z',
    ...overrides,
  };
}

const SAMPLE: Registration[] = [
  makeReg({
    id: 'r1',
    attendeeName: 'Ibrahim Sheriff',
    program: 'Cybersecurity',
    checkedIn: false,
    createdAt: '2027-01-01T10:00:00.000Z',
  }),
  makeReg({
    id: 'r2',
    attendeeName: 'Igbanam',
    program: 'Applied Informatics',
    checkedIn: true,
    createdAt: '2027-01-01T12:00:00.000Z',
  }),
  makeReg({
    id: 'r3',
    attendeeName: 'Ama Mensah',
    program: 'cybersecurity',
    checkedIn: true,
    ticketCode: 'TRQ-9Z8Y-7X6W',
    createdAt: '2027-01-01T11:00:00.000Z',
  }),
  makeReg({
    id: 'r4',
    attendeeName: '3rd Cohort Lead',
    program: 'Diploma in IT',
    checkedIn: false,
    createdAt: '2027-01-01T13:00:00.000Z',
  }),
];

describe('getInitials & getNameInitialLetter', () => {
  it('computes initials for multi-word, single-word, and empty names', () => {
    expect(getInitials('Ibrahim Sheriff')).toBe('IS');
    expect(getInitials('Igbanam')).toBe('IG');
    expect(getInitials('Ama Kofi Mensah')).toBe('AM');
    expect(getInitials('   ')).toBe('?');
  });

  it('maps leading letters to uppercase A-Z and non-letters to #', () => {
    expect(getNameInitialLetter('ibrahim')).toBe('I');
    expect(getNameInitialLetter('  Ama')).toBe('A');
    expect(getNameInitialLetter('3rd Cohort Lead')).toBe('#');
  });
});

describe('getProgramStats', () => {
  it('groups programs case-insensitively with checked-in and total counts', () => {
    const stats = getProgramStats(SAMPLE);
    expect(stats).toEqual([
      { key: 'cybersecurity', label: 'Cybersecurity', total: 2, checkedIn: 1 },
      { key: 'applied informatics', label: 'Applied Informatics', total: 1, checkedIn: 1 },
      { key: 'diploma in it', label: 'Diploma in IT', total: 1, checkedIn: 0 },
    ]);
  });
});

describe('getLetterStats', () => {
  it('includes only active letters sorted A-Z with # last and pending counts', () => {
    expect(getLetterStats(SAMPLE)).toEqual([
      { letter: 'A', total: 1, pending: 0 },
      { letter: 'I', total: 2, pending: 1 },
      { letter: '#', total: 1, pending: 1 },
    ]);
  });
});

describe('filterAndSortRoster', () => {
  it('filters by status, program, first letter, and search query', () => {
    expect(
      filterAndSortRoster(SAMPLE, {
        search: '',
        status: 'pending',
        programKey: 'all',
        letter: null,
        sort: 'alpha',
      }).map((r) => r.id)
    ).toEqual(['r4', 'r1']);

    expect(
      filterAndSortRoster(SAMPLE, {
        search: '',
        status: 'all',
        programKey: 'cybersecurity',
        letter: null,
        sort: 'alpha',
      }).map((r) => r.id)
    ).toEqual(['r3', 'r1']);

    expect(
      filterAndSortRoster(SAMPLE, {
        search: '',
        status: 'all',
        programKey: 'all',
        letter: 'I',
        sort: 'newest',
      }).map((r) => r.id)
    ).toEqual(['r1', 'r2']);

    expect(
      filterAndSortRoster(SAMPLE, {
        search: '9z8y',
        status: 'all',
        programKey: 'all',
        letter: null,
        sort: 'newest',
      }).map((r) => r.id)
    ).toEqual(['r3']);
  });

  it('sorts newest-first when sort is newest and no letter filter is active', () => {
    expect(
      filterAndSortRoster(SAMPLE, {
        search: '',
        status: 'all',
        programKey: 'all',
        letter: null,
        sort: 'newest',
      }).map((r) => r.id)
    ).toEqual(['r4', 'r2', 'r3', 'r1']);
  });
});
