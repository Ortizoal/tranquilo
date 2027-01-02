import { describe, it, expect } from 'vitest';
import { buildTurnoutReport } from '@/lib/turnout-report';
import type { Registration } from '@/types';

function makeReg(overrides: Partial<Registration>): Registration {
  return {
    id: overrides.id || 'reg_1',
    eventId: 'evt_1',
    eventSlug: 'summit',
    eventTitle: 'Summit',
    eventDate: '2027-03-01',
    eventStartTime: '10:00',
    eventVenue: 'Auditorium',
    attendeeName: 'Test User',
    attendeeEmail: 'test@example.edu',
    contact: '0240000000',
    program: '',
    ticketCode: 'TRQ-AAAA-BBBB',
    userId: null,
    checkedIn: false,
    checkedInAt: null,
    checkedInBy: null,
    emailStatus: 'sent',
    createdAt: '2027-02-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('buildTurnoutReport', () => {
  it('reconciles totals, rates, program breakdown, Unspecified bucket, and A-Z sorting', () => {
    const regs = [
      makeReg({ id: '1', attendeeName: 'Zoe Mensah', program: 'Cybersecurity', checkedIn: true }),
      makeReg({ id: '2', attendeeName: 'Ama Boateng', program: 'cybersecurity', checkedIn: false }),
      makeReg({ id: '3', attendeeName: 'Kojo Owusu', program: 'Applied Informatics', checkedIn: true }),
      makeReg({ id: '4', attendeeName: 'Ben Asare', program: '  ', checkedIn: false }),
    ];

    const report = buildTurnoutReport(regs, 8);
    expect(report.total).toBe(4);
    expect(report.checkedIn).toBe(2);
    expect(report.absent).toBe(2);
    expect(report.turnoutRate).toBe(50);
    expect(report.capacityFillRate).toBe(50);

    // Program totals reconcile to overall total
    expect(report.programs.reduce((sum, p) => sum + p.total, 0)).toBe(4);
    expect(report.programs.reduce((sum, p) => sum + p.checkedIn, 0)).toBe(2);
    expect(report.programs.find((p) => p.label === 'Unspecified')).toEqual({
      key: '__unspecified__',
      label: 'Unspecified',
      total: 1,
      checkedIn: 0,
      absent: 1,
      turnoutRate: 0,
    });

    expect(report.sortedAll.map((r) => r.attendeeName)).toEqual([
      'Ama Boateng',
      'Ben Asare',
      'Kojo Owusu',
      'Zoe Mensah',
    ]);
    expect(report.sortedCheckedIn.map((r) => r.attendeeName)).toEqual([
      'Kojo Owusu',
      'Zoe Mensah',
    ]);
    expect(report.sortedAbsent.map((r) => r.attendeeName)).toEqual([
      'Ama Boateng',
      'Ben Asare',
    ]);
  });

  it('handles empty registrations and zero capacity safely', () => {
    const report = buildTurnoutReport([], 0);
    expect(report.total).toBe(0);
    expect(report.checkedIn).toBe(0);
    expect(report.absent).toBe(0);
    expect(report.turnoutRate).toBe(0);
    expect(report.capacityFillRate).toBe(0);
    expect(report.programs).toEqual([]);
  });
});
