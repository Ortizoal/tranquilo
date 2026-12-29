'use client';

import React, { useState } from 'react';
import { Info, X } from 'lucide-react';
import { useAuth } from './AuthProvider';

export function SetupBanner() {
  const { isDemoMode } = useAuth();
  const [dismissed, setDismissed] = useState(false);

  if (!isDemoMode || dismissed) return null;

  return (
    <div className="no-print border-b border-amber-200 bg-amber-50/90 px-4 py-2 text-xs text-amber-950">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Info className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Preview Mode:</strong> Running with local browser storage until you add your{' '}
            <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">
              NEXT_PUBLIC_FIREBASE_*
            </code>{' '}
            keys to <code className="rounded bg-amber-100 px-1 py-0.5 font-mono text-[11px]">.env.local</code> or Vercel.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss preview notice"
          className="rounded p-1 text-amber-800 hover:bg-amber-200/60"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
