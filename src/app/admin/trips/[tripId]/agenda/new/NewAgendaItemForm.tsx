'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createAgendaItem } from '@/lib/agenda/actions';

type Member = {
  userId: string;
  name: string;
};

type Props = {
  tripId: number;
  defaultDate: string;
  activeMembers: Member[];
};

const CATEGORIES = [
  { value: '', label: 'None' },
  { value: 'travel', label: 'Travel' },
  { value: 'meal', label: 'Meal' },
  { value: 'play', label: 'Play' },
  { value: 'misc', label: 'Misc' },
] as const;

export function NewAgendaItemForm({ tripId, defaultDate, activeMembers }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  // Form state
  const [type, setType] = useState<'event' | 'carpool'>('event');
  const [dayDate, setDayDate] = useState(defaultDate);
  const [title, setTitle] = useState('');
  const [startTime, setStartTime] = useState('');
  const [endTime, setEndTime] = useState('');
  const [location, setLocation] = useState('');
  const [notes, setNotes] = useState('');
  const [category, setCategory] = useState('');
  // Carpool fields
  const [driverUserId, setDriverUserId] = useState(activeMembers[0]?.userId ?? '');
  const [capacity, setCapacity] = useState('4');
  const [fromLocation, setFromLocation] = useState('');
  const [toLocation, setToLocation] = useState('');

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Title is required.');
      return;
    }
    if (!dayDate) {
      setError('Date is required.');
      return;
    }
    if (type === 'carpool' && !driverUserId) {
      setError('Driver is required for carpool.');
      return;
    }

    startTransition(async () => {
      const result = await createAgendaItem(tripId, {
        dayDate,
        startTime: startTime || null,
        endTime: endTime || null,
        title: title.trim(),
        locationText: location.trim() || null,
        notes: notes.trim() || null,
        category: (category || null) as 'travel' | 'meal' | 'play' | 'misc' | null,
        type,
        ...(type === 'carpool'
          ? {
              driverUserId,
              capacity: Number(capacity),
              fromLocation: fromLocation.trim() || null,
              toLocation: toLocation.trim() || null,
            }
          : {}),
      });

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
      {/* Type toggle */}
      <div>
        <span className={labelClass}>Type</span>
        <div className="flex gap-2">
          {(['event', 'carpool'] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setType(t)}
              className={`rounded-pill px-5 py-2 label text-sm transition-colors ${
                type === t
                  ? 'bg-gold text-navy'
                  : 'bg-paper/10 text-paper/60 hover:bg-paper/20'
              }`}
            >
              {t === 'event' ? 'EVENT' : 'CARPOOL'}
            </button>
          ))}
        </div>
      </div>

      {/* Date */}
      <div>
        <label className={labelClass} htmlFor="dayDate">Date</label>
        <input
          id="dayDate"
          type="date"
          value={dayDate}
          onChange={(e) => setDayDate(e.target.value)}
          required
          className={inputClass}
        />
      </div>

      {/* Title */}
      <div>
        <label className={labelClass} htmlFor="title">Title</label>
        <input
          id="title"
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="e.g. Welcome Dinner"
          required
          className={inputClass}
        />
      </div>

      {/* Start time */}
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
        <label className={labelClass} htmlFor="location">Location</label>
        <input
          id="location"
          type="text"
          value={location}
          onChange={(e) => setLocation(e.target.value)}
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

      {/* Carpool-only fields */}
      {type === 'carpool' && (
        <>
          <div>
            <label className={labelClass} htmlFor="driver">Driver</label>
            <select
              id="driver"
              value={driverUserId}
              onChange={(e) => setDriverUserId(e.target.value)}
              required
              className={inputClass}
            >
              {activeMembers.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass} htmlFor="capacity">Passenger Capacity</label>
            <input
              id="capacity"
              type="number"
              min="1"
              max="20"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
              required
              className={inputClass}
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className={labelClass} htmlFor="fromLocation">From</label>
              <input
                id="fromLocation"
                type="text"
                value={fromLocation}
                onChange={(e) => setFromLocation(e.target.value)}
                placeholder="e.g. Hotel lobby"
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass} htmlFor="toLocation">To</label>
              <input
                id="toLocation"
                type="text"
                value={toLocation}
                onChange={(e) => setToLocation(e.target.value)}
                placeholder="e.g. Golf course"
                className={inputClass}
              />
            </div>
          </div>
        </>
      )}

      {error && (
        <p className="text-sm text-red-400">{error}</p>
      )}

      <div className="flex items-center gap-4">
        <button
          type="submit"
          disabled={isPending}
          className="rounded-pill bg-gold px-6 py-3 label text-navy hover:bg-gold/90 disabled:opacity-50 transition-colors"
        >
          {isPending ? 'SAVING…' : 'CREATE'}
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
