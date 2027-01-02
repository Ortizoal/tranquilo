import type { Registration } from '@/types';
import { getProgramStats } from './roster-filters';

export interface ProgramTurnoutRow {
  key: string;
  label: string;
  total: number;
  checkedIn: number;
  absent: number;
  turnoutRate: number;
}

export interface TurnoutReportSummary {
  total: number;
  capacity: number;
  checkedIn: number;
  absent: number;
  turnoutRate: number;
  capacityFillRate: number;
  programs: ProgramTurnoutRow[];
  sortedAll: Registration[];
  sortedCheckedIn: Registration[];
  sortedAbsent: Registration[];
}

export function buildTurnoutReport(
  registrations: Registration[],
  capacity: number
): TurnoutReportSummary {
  const total = registrations.length;
  const checkedIn = registrations.filter((r) => r.checkedIn).length;
  const absent = Math.max(0, total - checkedIn);
  const safeCapacity = Math.max(0, capacity || 0);
  const turnoutRate = total > 0 ? Math.round((checkedIn / total) * 100) : 0;
  const capacityFillRate =
    safeCapacity > 0 ? Math.min(100, Math.round((total / safeCapacity) * 100)) : 0;

  const programs: ProgramTurnoutRow[] = getProgramStats(registrations).map((stat) => {
    const rowAbsent = Math.max(0, stat.total - stat.checkedIn);
    return {
      key: stat.key,
      label: stat.label,
      total: stat.total,
      checkedIn: stat.checkedIn,
      absent: rowAbsent,
      turnoutRate: stat.total > 0 ? Math.round((stat.checkedIn / stat.total) * 100) : 0,
    };
  });

  // Include blank-program attendees so program breakdown sums always equal the event total
  const unspecified = registrations.filter((r) => !(r.program || '').trim());
  if (unspecified.length > 0) {
    const unspecCheckedIn = unspecified.filter((r) => r.checkedIn).length;
    programs.push({
      key: '__unspecified__',
      label: 'Unspecified',
      total: unspecified.length,
      checkedIn: unspecCheckedIn,
      absent: unspecified.length - unspecCheckedIn,
      turnoutRate: Math.round((unspecCheckedIn / unspecified.length) * 100),
    });
  }

  const byName = (a: Registration, b: Registration) =>
    a.attendeeName.localeCompare(b.attendeeName) || a.attendeeEmail.localeCompare(b.attendeeEmail);
  const sortedAll = [...registrations].sort(byName);
  const sortedCheckedIn = sortedAll.filter((r) => r.checkedIn);
  const sortedAbsent = sortedAll.filter((r) => !r.checkedIn);

  return {
    total,
    capacity: safeCapacity,
    checkedIn,
    absent,
    turnoutRate,
    capacityFillRate,
    programs,
    sortedAll,
    sortedCheckedIn,
    sortedAbsent,
  };
}
