'use client';

import React, { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { updateEvent } from '@/lib/store';
import type { EventCategory, EventStatus, TranquiloEvent } from '@/types';
import { COVER_THEMES, EVENT_CATEGORIES, compressImageToDataUrl } from '@/lib/utils';

interface EditEventModalProps {
  event: TranquiloEvent;
  registeredCount: number;
  onClose: () => void;
  onSaved: (updated: TranquiloEvent) => void;
}

export function EditEventModal({
  event,
  registeredCount,
  onClose,
  onSaved,
}: EditEventModalProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const [title, setTitle] = useState(event.title);
  const [description, setDescription] = useState(event.description);
  const [category, setCategory] = useState<EventCategory>(event.category);
  const [status, setStatus] = useState<EventStatus>(event.status);
  const [date, setDate] = useState(event.date);
  const [startTime, setStartTime] = useState(event.startTime);
  const [endTime, setEndTime] = useState(event.endTime);
  const [venue, setVenue] = useState(event.venue);
  const [department, setDepartment] = useState(event.department);
  const [capacity, setCapacity] = useState(event.capacity);
  const [coverColor, setCoverColor] = useState(event.coverColor);
  const [flyerUrl, setFlyerUrl] = useState(event.flyerUrl || '');
  const [flyerError, setFlyerError] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    const el = dialogRef.current;
    if (el && !el.open) {
      el.showModal();
    }
  }, []);

  const handleFlyerChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setFlyerError('');
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFlyerError('Please select a valid image file (PNG, JPG, or WebP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setFlyerError('Image is too large. Please pick a file under 8 MB.');
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 1200, 0.8);
      setFlyerUrl(compressed);
    } catch (err) {
      setFlyerError(err instanceof Error ? err.message : 'Could not process image.');
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setFlyerError('');

    const parsedCapacity = Number(capacity);
    if (!Number.isFinite(parsedCapacity) || parsedCapacity < 1) {
      setFormError('Capacity must be at least 1.');
      return;
    }
    if (parsedCapacity < registeredCount) {
      setFormError(
        `Capacity cannot be lower than the ${registeredCount} attendee${registeredCount === 1 ? '' : 's'} already registered.`
      );
      return;
    }
    if (!flyerUrl) {
      setFlyerError('An event picture or flyer is required.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateEvent(event.id, {
        title: title.trim(),
        description: description.trim(),
        category,
        status,
        date,
        startTime,
        endTime,
        venue: venue.trim(),
        department: department.trim() || 'Department',
        capacity: Math.floor(parsedCapacity),
        coverColor,
        flyerUrl,
      });
      if (updated) {
        onSaved(updated);
      }
      dialogRef.current?.close();
    } catch (err) {
      console.error('Update event error:', err);
      setFormError(
        err instanceof Error ? err.message : 'Failed to save changes. Please try again.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      aria-labelledby="edit-event-title"
      className="m-auto w-full max-w-2xl rounded-3xl border border-slate-200 bg-white p-0 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
        <h2 id="edit-event-title" className="text-xl font-bold text-slate-900">
          Edit event details
        </h2>
        <button
          type="button"
          onClick={() => dialogRef.current?.close()}
          aria-label="Close modal"
          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100"
        >
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>

      <form onSubmit={handleSubmit} className="max-h-[75dvh] space-y-4 overflow-y-auto p-6">
        {formError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs font-medium text-rose-800"
          >
            {formError}
          </div>
        )}

        <div>
          <label htmlFor="edit-evt-title" className="block text-sm font-medium text-slate-700">
            Event title
          </label>
          <input
            id="edit-evt-title"
            type="text"
            required
            autoFocus
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="field-input mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none focus:ring-2 focus:ring-teal-600/20"
          />
          <p className="mt-1 text-xs text-slate-500">
            Your existing shareable link stays the same even if you rename the event.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="edit-evt-cat" className="block text-sm font-medium text-slate-700">
              Category
            </label>
            <select
              id="edit-evt-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as EventCategory)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            >
              {EVENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="edit-evt-status" className="block text-sm font-medium text-slate-700">
              Status
            </label>
            <select
              id="edit-evt-status"
              value={status}
              onChange={(e) => setStatus(e.target.value as EventStatus)}
              className="mt-1 w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            >
              <option value="published">Published (Open)</option>
              <option value="draft">Draft (Hidden)</option>
              <option value="completed">Completed (Closed)</option>
            </select>
          </div>
          <div>
            <label htmlFor="edit-evt-dept" className="block text-sm font-medium text-slate-700">
              Department
            </label>
            <input
              id="edit-evt-dept"
              type="text"
              required
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>
        <p className="-mt-2 text-xs text-slate-500">
          Setting status to <strong>Draft</strong> or <strong>Completed</strong> closes public
          registration until re-published.
        </p>

        <div className="grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="edit-evt-date" className="block text-sm font-medium text-slate-700">
              Date
            </label>
            <input
              id="edit-evt-date"
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-evt-start" className="block text-sm font-medium text-slate-700">
              Start time
            </label>
            <input
              id="edit-evt-start"
              type="time"
              required
              value={startTime}
              onChange={(e) => setStartTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-evt-end" className="block text-sm font-medium text-slate-700">
              End time
            </label>
            <input
              id="edit-evt-end"
              type="time"
              required
              value={endTime}
              onChange={(e) => setEndTime(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <div>
            <label htmlFor="edit-evt-venue" className="block text-sm font-medium text-slate-700">
              Venue / Location
            </label>
            <input
              id="edit-evt-venue"
              type="text"
              required
              value={venue}
              onChange={(e) => setVenue(e.target.value)}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="edit-evt-cap" className="block text-sm font-medium text-slate-700">
              Capacity
            </label>
            <input
              id="edit-evt-cap"
              type="number"
              min={Math.max(1, registeredCount)}
              required
              value={capacity}
              onChange={(e) => setCapacity(Number(e.target.value))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label htmlFor="edit-evt-desc" className="block text-sm font-medium text-slate-700">
            Description
          </label>
          <textarea
            id="edit-evt-desc"
            rows={3}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-teal-600 focus:outline-none"
          />
        </div>

        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">
            Event picture or flyer <span className="text-rose-600">*</span>
          </p>
          {flyerUrl ? (
            <div className="relative overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={flyerUrl}
                alt="Event flyer preview"
                className="max-h-48 w-full object-cover"
              />
              <label
                htmlFor="edit-evt-flyer"
                className="absolute right-2.5 top-2.5 inline-flex cursor-pointer items-center gap-1 rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-white backdrop-blur-sm hover:bg-slate-900"
              >
                <ImagePlus className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Replace flyer</span>
                <input
                  id="edit-evt-flyer"
                  type="file"
                  accept="image/*"
                  onChange={(e) => void handleFlyerChange(e)}
                  className="sr-only"
                />
              </label>
            </div>
          ) : (
            <label
              htmlFor="edit-evt-flyer"
              className="flex cursor-pointer flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center transition hover:border-teal-500 hover:bg-teal-50/40"
            >
              <ImagePlus className="h-6 w-6 text-teal-600" aria-hidden="true" />
              <span className="text-xs font-semibold text-slate-800">
                Click to upload an event flyer or cover photo
              </span>
              <input
                id="edit-evt-flyer"
                type="file"
                accept="image/*"
                onChange={(e) => void handleFlyerChange(e)}
                className="sr-only"
              />
            </label>
          )}
          {flyerError && (
            <p role="alert" className="mt-1.5 text-xs font-medium text-rose-600">
              {flyerError}
            </p>
          )}
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">
            Card color theme <span className="text-slate-400">(accent / fallback)</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {COVER_THEMES.map((theme) => (
              <button
                key={theme.id}
                type="button"
                onClick={() => setCoverColor(theme.value)}
                className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                  coverColor === theme.value
                    ? 'border-slate-900 bg-slate-900 text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <span className={`h-3 w-3 rounded-full bg-gradient-to-br ${theme.value}`} />
                {theme.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            className="rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving}
            className="rounded-xl bg-teal-700 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-60"
          >
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
