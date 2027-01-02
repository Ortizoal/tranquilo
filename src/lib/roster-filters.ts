import type { Registration } from '@/types';

export type RosterStatusFilter = 'all' | 'pending' | 'checked_in';
export type RosterSortOrder = 'newest' | 'alpha';

export interface ProgramStat {
  key: string;
  label: string;
  total: number;
  checkedIn: number;
}

export interface LetterStat {
  letter: string;
  total: number;
  pending: number;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

export function getNameInitialLetter(name: string): string {
  const firstChar = name.trim().charAt(0).toUpperCase();
  return /^[A-Z]$/.test(firstChar) ? firstChar : '#';
}

export function getProgramStats(registrations: Registration[]): ProgramStat[] {
  const buckets = new Map<string, ProgramStat>();

  for (const reg of registrations) {
    const label = (reg.program || '').trim();
    if (!label) continue;
    const key = label.toLowerCase();
    const existing = buckets.get(key);
    if (existing) {
      existing.total += 1;
      if (reg.checkedIn) existing.checkedIn += 1;
    } else {
      buckets.set(key, {
        key,
        label,
        total: 1,
        checkedIn: reg.checkedIn ? 1 : 0,
      });
    }
  }

  return Array.from(buckets.values()).sort(
    (a, b) => b.total - a.total || a.label.localeCompare(b.label)
  );
}

export function getLetterStats(registrations: Registration[]): LetterStat[] {
  const buckets = new Map<string, LetterStat>();

  for (const reg of registrations) {
    const letter = getNameInitialLetter(reg.attendeeName);
    const existing = buckets.get(letter);
    if (existing) {
      existing.total += 1;
      if (!reg.checkedIn) existing.pending += 1;
    } else {
      buckets.set(letter, {
        letter,
        total: 1,
        pending: reg.checkedIn ? 0 : 1,
      });
    }
  }

  return Array.from(buckets.values()).sort((a, b) => {
    if (a.letter === '#') return 1;
    if (b.letter === '#') return -1;
    return a.letter.localeCompare(b.letter);
  });
}

export interface RosterFilterOptions {
  search: string;
  status: RosterStatusFilter;
  programKey: string; // 'all' or lowercased program name
  letter: string | null; // 'A'-'Z', '#', or null
  sort: RosterSortOrder;
}

export function filterAndSortRoster(
  registrations: Registration[],
  options: RosterFilterOptions
): Registration[] {
  const q = options.search.trim().toLowerCase();

  const filtered = registrations.filter((reg) => {
    if (options.status === 'pending' && reg.checkedIn) return false;
    if (options.status === 'checked_in' && !reg.checkedIn) return false;

    if (
      options.programKey !== 'all' &&
      (reg.program || '').trim().toLowerCase() !== options.programKey
    ) {
      return false;
    }

    if (options.letter && getNameInitialLetter(reg.attendeeName) !== options.letter) {
      return false;
    }

    if (q) {
      const hay = [
        reg.attendeeName,
        reg.attendeeEmail,
        reg.ticketCode,
        reg.contact || '',
        reg.program || '',
      ]
        .join(' ')
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }

    return true;
  });

  const sorted = [...filtered];
  if (options.sort === 'alpha' || options.letter !== null) {
    sorted.sort((a, b) =>
      a.attendeeName.localeCompare(b.attendeeName, undefined, { sensitivity: 'base' })
    );
  } else {
    sorted.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  return sorted;
}
