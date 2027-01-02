'use client';

import React, { useState } from 'react';
import { MailWarning } from 'lucide-react';
import { useAuth } from './AuthProvider';

export function EmailVerifyBanner() {
  const { user, emailVerified, isDemoMode, resendVerificationEmail, refreshAuthStatus } = useAuth();
  const [sending, setSending] = useState(false);
  const [checking, setChecking] = useState(false);
  const [notice, setNotice] = useState('');

  if (!user || emailVerified || isDemoMode) return null;

  const handleResend = async () => {
    setSending(true);
    setNotice('');
    try {
      await resendVerificationEmail();
      setNotice('Verification email sent! Check your inbox and spam folder.');
    } catch {
      setNotice('Could not send right now. Please wait a minute and try again.');
    } finally {
      setSending(false);
    }
  };

  const handleRefresh = async () => {
    setChecking(true);
    setNotice('');
    try {
      const verified = await refreshAuthStatus();
      if (!verified) {
        setNotice('Not verified yet — click the link in your email first.');
      }
    } finally {
      setChecking(false);
    }
  };

  return (
    <div className="no-print border-b border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-950">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <MailWarning className="h-4 w-4 shrink-0 text-amber-700" aria-hidden="true" />
          <p>
            <strong>Verify your email ({user.email})</strong> to host events, check attendees in,
            view tickets registered under this address, and access volunteer assignments.
            {notice && <span className="ml-2 font-semibold text-teal-800">{notice}</span>}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleResend()}
            disabled={sending}
            className="rounded-lg border border-amber-300 bg-white px-2.5 py-1 font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
          >
            {sending ? 'Sending...' : 'Resend link'}
          </button>
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={checking}
            className="rounded-lg bg-amber-800 px-2.5 py-1 font-semibold text-white hover:bg-amber-900 disabled:opacity-60"
          >
            {checking ? 'Checking...' : "I've verified"}
          </button>
        </div>
      </div>
    </div>
  );
}
