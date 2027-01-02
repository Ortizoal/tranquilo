import { describe, it, expect, vi, afterEach } from 'vitest';
import {
  getScanFeedbackKind,
  playScanFeedback,
  summarizeCheckInProgress,
} from '@/lib/scan-feedback';

describe('getScanFeedbackKind', () => {
  it('maps check-in statuses to success, warning, and error feedback kinds', () => {
    expect(getScanFeedbackKind('success')).toBe('success');
    expect(getScanFeedbackKind('ready')).toBe('success');
    expect(getScanFeedbackKind('already_checked_in')).toBe('warning');
    expect(getScanFeedbackKind('wrong_event')).toBe('error');
    expect(getScanFeedbackKind('not_found')).toBe('error');
  });
});

describe('summarizeCheckInProgress', () => {
  const sampleEvents = [
    { id: 'evt_1', registeredCount: 50, checkedInCount: 20 },
    { id: 'evt_2', registeredCount: 30, checkedInCount: 30 },
  ];

  it('summarizes a single selected event accurately', () => {
    expect(summarizeCheckInProgress(sampleEvents, 'evt_1')).toEqual({
      checkedIn: 20,
      registered: 50,
      percentage: 40,
      remaining: 30,
    });
  });

  it('aggregates across all events when no event is selected', () => {
    expect(summarizeCheckInProgress(sampleEvents, '')).toEqual({
      checkedIn: 50,
      registered: 80,
      percentage: 63,
      remaining: 30,
    });
  });

  it('handles zero registrations and caps percentage at 100', () => {
    expect(summarizeCheckInProgress([], '')).toEqual({
      checkedIn: 0,
      registered: 0,
      percentage: 0,
      remaining: 0,
    });
    expect(
      summarizeCheckInProgress([{ id: 'evt_over', registeredCount: 10, checkedInCount: 12 }], 'evt_over')
    ).toEqual({
      checkedIn: 12,
      registered: 10,
      percentage: 100,
      remaining: 0,
    });
  });
});

describe('playScanFeedback', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('triggers distinct vibration patterns and safely no-ops when AudioContext is unavailable', () => {
    const vibrate = vi.fn();
    vi.stubGlobal('navigator', { vibrate });

    playScanFeedback('success', { soundEnabled: true });
    playScanFeedback('warning', { soundEnabled: false });
    playScanFeedback('error', { soundEnabled: true });

    expect(vibrate).toHaveBeenNthCalledWith(1, [60]);
    expect(vibrate).toHaveBeenNthCalledWith(2, [90, 60, 90]);
    expect(vibrate).toHaveBeenNthCalledWith(3, [180, 70, 180]);
  });
});
