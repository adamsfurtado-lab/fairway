'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createTrip } from '@/lib/trips/actions';

function slugify(s: string): string {
  return s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

export function NewTripForm() {
  const router = useRouter();
  const [name, setName] = useState('');
  const [year, setYear] = useState<number>(new Date().getFullYear());
  const [slug, setSlug] = useState('');
  const [venue, setVenue] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [deposit, setDeposit] = useState('');
  const [venmoHandle, setVenmoHandle] = useState('');
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const effectiveSlug = slug || slugify(name);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInviteUrl(null);
    startTransition(async () => {
      const depositCents = deposit.trim()
        ? Math.round(parseFloat(deposit) * 100)
        : 0;
      const res = await createTrip({
        name: name.trim(),
        year,
        slug: effectiveSlug,
        venue: venue.trim() || undefined,
        startDate: startDate || undefined,
        endDate: endDate || undefined,
        depositCents,
        venmoHandle: venmoHandle.trim() || undefined,
      });
      if (!res.ok) {
        setError(res.error);
        return;
      }
      const origin = typeof window !== 'undefined' ? window.location.origin : '';
      setInviteUrl(`${origin}/join/${res.slug}?t=${res.inviteToken}`);
      router.refresh();
    });
  }

  if (inviteUrl) {
    return (
      <div className="flex flex-col gap-6 max-w-lg">
        <p className="label text-aqua">INVITE LINK</p>
        <p className="break-all font-mono text-sm text-paper/80">{inviteUrl}</p>
        <p className="text-paper/60 text-sm">
          Share this with players. Token rotation comes later — for now treat
          this URL as the single entry point to the trip.
        </p>
        <a
          href="/admin"
          className="rounded-pill bg-gold px-4 py-3 text-center label text-navy max-w-sm"
        >
          BACK TO ADMIN
        </a>
      </div>
    );
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4 max-w-lg">
      <label className="label text-paper/60" htmlFor="name">Trip name</label>
      <input
        id="name"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder="Rhody Cup II"
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      <label className="label text-paper/60" htmlFor="year">Year</label>
      <input
        id="year"
        type="number"
        required
        value={year}
        onChange={(e) => setYear(parseInt(e.target.value, 10) || year)}
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      <label className="label text-paper/60" htmlFor="slug">URL slug</label>
      <input
        id="slug"
        value={slug}
        onChange={(e) => setSlug(slugify(e.target.value))}
        placeholder={effectiveSlug || 'auto-from-name'}
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 font-mono text-sm text-paper focus:border-gold focus:outline-none"
      />
      <p className="text-xs text-paper/50">
        Invite URL will be: /join/{effectiveSlug || '…'}
      </p>

      <label className="label text-paper/60" htmlFor="venue">Venue</label>
      <input
        id="venue"
        value={venue}
        onChange={(e) => setVenue(e.target.value)}
        placeholder="Myrtle Beach"
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      <div className="grid grid-cols-2 gap-4">
        <div className="flex flex-col gap-2">
          <label className="label text-paper/60" htmlFor="start">Start</label>
          <input
            id="start"
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="label text-paper/60" htmlFor="end">End</label>
          <input
            id="end"
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
          />
        </div>
      </div>

      <label className="label text-paper/60" htmlFor="deposit">Deposit (USD)</label>
      <input
        id="deposit"
        type="number"
        step="0.01"
        value={deposit}
        onChange={(e) => setDeposit(e.target.value)}
        placeholder="250"
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      <label className="label text-paper/60" htmlFor="venmo">Venmo handle (optional)</label>
      <input
        id="venmo"
        value={venmoHandle}
        onChange={(e) => setVenmoHandle(e.target.value)}
        placeholder="@afurtado"
        className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}

      <button
        type="submit"
        disabled={pending || !name.trim() || !effectiveSlug}
        className="rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50"
      >
        {pending ? 'CREATING…' : 'CREATE TRIP'}
      </button>
    </form>
  );
}
