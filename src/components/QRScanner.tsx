'use client';

import React, { useEffect, useRef, useState, useCallback } from 'react';
import { Camera, CameraOff, Keyboard, RefreshCw } from 'lucide-react';

interface QRScannerProps {
  onScan: (decodedText: string) => void;
  paused?: boolean;
  submitLabel?: string;
}

export function QRScanner({ onScan, paused = false, submitLabel = 'Check In' }: QRScannerProps) {
  const scannerRef = useRef<{
    stop: () => Promise<void>;
    clear: () => void;
    isScanning: boolean;
  } | null>(null);
  const lastScannedRef = useRef<{ text: string; time: number }>({ text: '', time: 0 });
  const pausedRef = useRef(paused);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string>('');
  const [starting, setStarting] = useState(false);
  const [manualCode, setManualCode] = useState('');

  useEffect(() => {
    pausedRef.current = paused;
  }, [paused]);

  const stopCamera = useCallback(async () => {
    const inst = scannerRef.current;
    if (inst) {
      try {
        if (inst.isScanning) {
          await inst.stop();
        }
        inst.clear();
      } catch {
        // Ignore cleanup errors
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setCameraError('');
    setStarting(true);
    try {
      const { Html5Qrcode } = await import('html5-qrcode');
      await stopCamera();
      const html5QrCode = new Html5Qrcode('tranquilo-qr-reader');
      scannerRef.current = html5QrCode;

      await html5QrCode.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText: string) => {
          if (pausedRef.current) return;
          const now = Date.now();
          // Debounce duplicate consecutive scans for 4 seconds
          if (
            decodedText === lastScannedRef.current.text &&
            now - lastScannedRef.current.time < 4000
          ) {
            return;
          }
          lastScannedRef.current = { text: decodedText, time: now };
          onScan(decodedText);
        },
        () => {
          // Ignore frame decode misses
        }
      );
      setCameraActive(true);
    } catch (err) {
      console.error('QR camera error:', err);
      setCameraError(
        'Could not access the camera. Allow camera permissions in your browser, or enter the ticket code manually below.'
      );
      setCameraActive(false);
    } finally {
      setStarting(false);
    }
  }, [onScan, stopCamera]);

  useEffect(() => {
    return () => {
      void stopCamera();
    };
  }, [stopCamera]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualCode.trim()) return;
    onScan(manualCode.trim());
    setManualCode('');
  };

  return (
    <div className="space-y-5">
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 text-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
          <div className="flex items-center gap-2 text-sm font-medium">
            <Camera className="h-4 w-4 text-teal-400" aria-hidden="true" />
            <span>{cameraActive ? 'Camera active — point at QR ticket' : 'QR Camera Scanner'}</span>
          </div>
          {cameraActive ? (
            <button
              type="button"
              onClick={() => void stopCamera()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-slate-700"
            >
              <CameraOff className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Stop camera</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startCamera()}
              disabled={starting}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-teal-500 disabled:opacity-60"
            >
              {starting ? (
                <RefreshCw className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              <span>{starting ? 'Starting...' : 'Start camera'}</span>
            </button>
          )}
        </div>

        <div className="relative flex min-h-[260px] flex-col items-center justify-center p-4">
          <div id="tranquilo-qr-reader" className="w-full max-w-sm overflow-hidden rounded-xl" />
          {!cameraActive && !starting && (
            <div className="pointer-events-none flex flex-col items-center gap-2 py-8 text-center text-slate-300">
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-slate-800 text-teal-400">
                <Camera className="h-7 w-7" aria-hidden="true" />
              </div>
              <p className="text-sm font-medium">Tap &ldquo;Start camera&rdquo; to scan attendee tickets</p>
              <p className="max-w-xs text-xs text-slate-400">
                Works on phones, tablets, and laptops with a rear or front camera.
              </p>
            </div>
          )}
        </div>

        {cameraError && (
          <div
            role="alert"
            className="border-t border-amber-500/30 bg-amber-950/60 px-4 py-3 text-xs text-amber-200"
          >
            {cameraError}
          </div>
        )}
      </div>

      {/* Manual Ticket Code Entry */}
      <form
        onSubmit={handleManualSubmit}
        className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-slate-800">
          <Keyboard className="h-4 w-4 text-teal-600" aria-hidden="true" />
          <span>Manual Ticket Check-In</span>
        </div>
        <div className="flex flex-col gap-2.5 sm:flex-row">
          <label htmlFor="manual-ticket-code" className="sr-only">
            Ticket code
          </label>
          <input
            id="manual-ticket-code"
            type="text"
            value={manualCode}
            onChange={(e) => setManualCode(e.target.value)}
            placeholder="e.g. TRQ-5N7R-4W2Q"
            className="flex-1 rounded-xl border border-slate-300 px-4 py-2.5 font-mono text-sm uppercase tracking-wider text-slate-900 placeholder:font-sans placeholder:normal-case placeholder:tracking-normal placeholder:text-slate-400 focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <button
            type="submit"
            disabled={!manualCode.trim() || paused}
            className="rounded-xl bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:opacity-50"
          >
            {submitLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
