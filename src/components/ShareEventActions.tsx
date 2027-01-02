'use client';

import React, { useState, useSyncExternalStore } from 'react';
import { Check, Copy, MessageCircle, Share2 } from 'lucide-react';
import {
  buildEventShareText,
  buildWhatsAppShareUrl,
  type ShareableEventInfo,
} from '@/lib/share';
import { getShareableUrl } from '@/lib/utils';

interface ShareEventActionsProps {
  event: ShareableEventInfo;
  compact?: boolean;
  /** Optional variant matching the teal share banner on the manage event page */
  primaryCopy?: boolean;
  /** Hide the separate Copy link button and keep WhatsApp + Share (Share falls back to copy on desktop) */
  hideCopy?: boolean;
}

const emptySubscribe = () => () => {};
const getNativeShareSnapshot = () =>
  typeof navigator !== 'undefined' && typeof navigator.share === 'function';
const getServerShareSnapshot = () => false;

export function ShareEventActions({
  event,
  compact = false,
  primaryCopy = false,
  hideCopy = false,
}: ShareEventActionsProps) {
  const [copied, setCopied] = useState(false);
  const supportsNativeShare = useSyncExternalStore(
    emptySubscribe,
    getNativeShareSnapshot,
    getServerShareSnapshot
  );

  const url = getShareableUrl(event.slug);
  const whatsappUrl = buildWhatsAppShareUrl(event, url);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt('Copy this shareable registration link:', url);
    }
  };

  const handleNativeShare = async () => {
    if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') {
      await handleCopy();
      return;
    }
    try {
      await navigator.share({
        title: event.title,
        text: buildEventShareText(event),
        url,
      });
    } catch (err) {
      // Ignore user dismissing the native share sheet
      if (err instanceof DOMException && err.name === 'AbortError') return;
      await handleCopy();
    }
  };

  const sizeClasses = compact ? 'px-3 py-2 text-xs' : 'px-3.5 py-2 text-xs';
  const copyClasses = primaryCopy
    ? 'bg-teal-700 text-white hover:bg-teal-800'
    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';
  const showShareButton = hideCopy || supportsNativeShare;
  const shareClasses =
    hideCopy && primaryCopy
      ? 'bg-teal-700 text-white hover:bg-teal-800'
      : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <a
        href={whatsappUrl}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Share ${event.title} on WhatsApp`}
        className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 font-semibold text-emerald-800 transition hover:bg-emerald-100 ${sizeClasses}`}
      >
        <MessageCircle className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        <span>WhatsApp</span>
      </a>

      {showShareButton && (
        <button
          type="button"
          onClick={() => void handleNativeShare()}
          aria-label={`Share ${event.title}`}
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-semibold transition ${sizeClasses} ${shareClasses}`}
        >
          {hideCopy && copied ? (
            <>
              <Check
                className={`h-3.5 w-3.5 ${primaryCopy ? 'text-white' : 'text-emerald-600'}`}
                aria-hidden="true"
              />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Share</span>
            </>
          )}
        </button>
      )}

      {!hideCopy && (
        <button
          type="button"
          onClick={() => void handleCopy()}
          aria-label={`Copy registration link for ${event.title}`}
          className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl font-semibold transition ${sizeClasses} ${copyClasses}`}
        >
          {copied ? (
            <>
              <Check
                className={`h-3.5 w-3.5 ${primaryCopy ? 'text-white' : 'text-emerald-600'}`}
                aria-hidden="true"
              />
              <span>Copied!</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{compact ? 'Copy' : 'Copy link'}</span>
            </>
          )}
        </button>
      )}
    </div>
  );
}
