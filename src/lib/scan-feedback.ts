export type ScanFeedbackKind = 'success' | 'warning' | 'error';

export type CheckInStatusLike =
  | 'success'
  | 'already_checked_in'
  | 'not_found'
  | 'wrong_event'
  | 'ready';

export interface CheckInProgressSummary {
  checkedIn: number;
  registered: number;
  percentage: number;
  remaining: number;
}

export function getScanFeedbackKind(status: CheckInStatusLike): ScanFeedbackKind {
  if (status === 'success' || status === 'ready') return 'success';
  if (status === 'already_checked_in') return 'warning';
  return 'error';
}

export function summarizeCheckInProgress(
  events: Array<{ id: string; registeredCount: number; checkedInCount: number }>,
  selectedEventId: string
): CheckInProgressSummary {
  const scoped = selectedEventId ? events.filter((e) => e.id === selectedEventId) : events;
  const registered = scoped.reduce((sum, evt) => sum + Math.max(0, evt.registeredCount || 0), 0);
  const checkedIn = scoped.reduce((sum, evt) => sum + Math.max(0, evt.checkedInCount || 0), 0);
  const percentage =
    registered > 0 ? Math.min(100, Math.round((checkedIn / registered) * 100)) : 0;

  return {
    checkedIn,
    registered,
    percentage,
    remaining: Math.max(0, registered - checkedIn),
  };
}

let sharedAudioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  try {
    if (!sharedAudioContext || sharedAudioContext.state === 'closed') {
      sharedAudioContext = new AudioCtx();
    }
    return sharedAudioContext;
  } catch {
    return null;
  }
}

export function unlockScanAudio(): void {
  const ctx = getAudioContext();
  if (ctx && ctx.state === 'suspended') {
    void ctx.resume().catch(() => {
      // Ignore browser autoplay restrictions
    });
  }
}

function playTone(
  ctx: AudioContext,
  frequency: number,
  startOffsetSec: number,
  durationSec: number,
  type: OscillatorType,
  gainPeak: number
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(frequency, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.linearRampToValueAtTime(gainPeak, now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

const VIBRATE_PATTERNS: Record<ScanFeedbackKind, number[]> = {
  success: [60],
  warning: [90, 60, 90],
  error: [180, 70, 180],
};

export function playScanFeedback(
  kind: ScanFeedbackKind,
  options: { soundEnabled?: boolean } = {}
): void {
  const soundEnabled = options.soundEnabled !== false;

  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(VIBRATE_PATTERNS[kind]);
    } catch {
      // Ignore unsupported vibration failures
    }
  }

  if (!soundEnabled) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const emit = () => {
    try {
      if (kind === 'success') {
        playTone(ctx, 1046.5, 0, 0.09, 'sine', 0.16); // C6
        playTone(ctx, 1318.5, 0.085, 0.14, 'sine', 0.18); // E6
      } else if (kind === 'warning') {
        playTone(ctx, 440, 0, 0.09, 'triangle', 0.16);
        playTone(ctx, 440, 0.13, 0.11, 'triangle', 0.16);
      } else {
        playTone(ctx, 240, 0, 0.12, 'sawtooth', 0.1);
        playTone(ctx, 180, 0.12, 0.16, 'sawtooth', 0.1);
      }
    } catch {
      // Ignore Web Audio synthesis errors
    }
  };

  if (ctx.state === 'suspended') {
    void ctx.resume().then(emit).catch(() => {});
  } else {
    emit();
  }
}
