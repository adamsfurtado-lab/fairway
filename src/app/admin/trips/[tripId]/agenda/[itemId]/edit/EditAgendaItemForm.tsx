'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateAgendaItem } from '@/lib/files/actions';

type AgendaItemData = {
  id: number;
  title: string;
  startTime: string | null;
  endTime: string | null;
  locationText: string | null;
  notes: string | null;
  category: 'travel' | 'meal' | 'play' | 'misc' | null;
};

type Props = {
  tripId: number;
  item: AgendaItemData;
};

const CATEGORIES = [
  { value: '', label: 'None' },
  { value: 'travel', label: 'Travel' },
  { value: 'meal', label: 'Meal' },
  { value: 'play', label: 'Play' },
  { value: 'misc', label: 'Misc' },
] as const;

export function EditAgendaItemForm({ tripId, item }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState(item.title);
  const [startTime, setStartTime] = useState(item.startTime ?? '');
  const [endTime, setEndTime] = useState(item.endTime ?? '');
  const [locationText, setLocationText] = useState(item.locationText ?? '');
  const [notes, setNotes] = useState(item.notes ?? '');
  const [category, setCategory] = useState(item.category ?? '');
  const [notifyGroup, setNotifyGroup] = useState(false);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Title is required.');
      return;
    }

    startTransition(async () => {
      const result = await updateAgendaItem(
        item.id,
        {
          title: title.trim(),
          startTime: startTime || null,
          endTime: endTime || null,
          locationText: locationText.trim() || null,
          notes: notes.trim() || null,
          category: (category || null) as 'travel' | 'meal' | 'play' | 'misc' | null,
        },
        notifyGroup,
      );

      if (result.ok) {
        router.push(`/trips/${tripId}/schedule`);
      } else {
        setError(result.error);
      }
    });
  }

  const inputClass =
    'w-full rounded-card bg-navy-2/40 border border-paper/20 text-paper px-4 py-3 text-sm placeholder:text-paper/30 focus:outline-none focus:border-aqua/60';
  const labelClass = 'label text-paper/60 text-xs mb-1 block';

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-6 max-w-xl">
      {/* Title */}
      <div>
        <label className={labelClass} htmlFor="title">Title</label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          required
          className={inputClass}
        />
      </div>

      {/* Start / End time */}
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className={labelClass} htmlFor="startTime">Start Time</label>
          <input
            id="startTime"
            type="time"
            value={startTime}
            onChange={(e) => setStartTime(e.target.value)}
            className={inputClass}
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="endTime">End Time</label>
          <input
            id="endTime"
            type="time"
            value={endTime}
            onChange={(e) => setEndTime(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      {/* Location */}
      <div>
        <label className={labelClass} htmlFor="locationText">Location</label>
        <input
          id="locationText"
          type="text"
          value={locationText}
          onChange={(e) => setLocationText(e.target.value)}
          placeholder="e.g. The Clubhouse"
          className={inputClass}
        />
      </div>

      {/* Notes */}
      <div>
        <label className={labelClass} htmlFor="notes">Notes</label>
        <textarea
          id="notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={3}
          placeholder="Optional notes or details…"
          className={`${inputClass} resize-none`}
        />
      </div>

      {/* Category */}
      <div>
        <label className={labelClass} htmlFor="category">Category</label>
        <select
          id="category"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className={inputClass}
        >
          {CATEGORIES.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
      </div>

      {/* Notify group checkbox */}
      <label className="flex items-center gap-3 cursor-pointer">
        <input
          type="checkbox"
          checked={notifyGroup}
          onChange={(e) => setNotifyGroup(e.target.checked)}
          className="w-4 h-4 rounded accent-gold"
        />
        <span className="label text-paper/70 text-sm">
          Notify group of this change
        </span>
      </label>

      {error && <p className="text-sm text-red-400">{error}</p>}

      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-pill bg-gold px-6 py-3 label text-navy hover:bg-gold/90 disabled:opacity-50 transition-colors"
        >
          {isPending ? 'SAVING…' : 'SAVE CHANGES'}
        </button>
        <a
          href={`/trips/${tripId}/schedule`}
          className="label text-paper/50 hover:text-paper text-sm transition-colors"
        >
          CANCEL
        </a>
      </div>
    </form>
  );
}
