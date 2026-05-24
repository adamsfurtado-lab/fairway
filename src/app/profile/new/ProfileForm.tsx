'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';
import type { Database } from '@/lib/db/types';

type UserProfileInsert = Database['public']['Tables']['user_profiles']['Insert'];
type MembershipInsert = Database['public']['Tables']['trip_memberships']['Insert'];
type PendingSignupInsert = Database['public']['Tables']['pending_signups']['Insert'];

type GhinSuccess = { index: number; last_updated: string; source: 'ghin' };
type GhinError = { error: string; fallback: 'manual' };

export function ProfileForm({
  tripId,
  tripSlug,
  phone,
}: {
  tripId: number;
  tripName: string;
  tripSlug: string;
  phone: string;
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [ghin, setGhin] = useState('');
  const [handicapIndex, setHandicapIndex] = useState('');
  const [ghinStatus, setGhinStatus] = useState<
    | { kind: 'idle' }
    | { kind: 'fetching' }
    | { kind: 'fetched'; label: string }
    | { kind: 'error'; message: string }
  >({ kind: 'idle' });
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  async function fetchGhin() {
    if (!ghin.trim()) {
      setGhinStatus({ kind: 'error', message: 'Enter your GHIN number first' });
      return;
    }
    setGhinStatus({ kind: 'fetching' });
    try {
      const res = await fetch(`/api/ghin/lookup?ghin=${encodeURIComponent(ghin.trim())}`);
      const json = (await res.json()) as GhinSuccess | GhinError;
      if ('fallback' in json) {
        setGhinStatus({ kind: 'error', message: json.error });
      } else {
        setHandicapIndex(String(json.index));
        setGhinStatus({
          kind: 'fetched',
          label: `Fetched: ${json.index} (as of ${json.last_updated})`,
        });
      }
    } catch {
      setGhinStatus({ kind: 'error', message: 'GHIN service unavailable' });
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setError('Session expired. Start over.');
        router.push(`/join/${tripSlug}`);
        return;
      }

      const parsedIndex = handicapIndex !== '' ? parseFloat(handicapIndex) : null;

      const profileRow: UserProfileInsert = {
        user_id: user.id,
        name: name.trim(),
        phone,
        ghin_number: ghin.trim() || null,
        default_handicap_index: parsedIndex,
      };
      const { error: profileError } = await supabase
        .from('user_profiles')
        .upsert(profileRow);
      if (profileError) {
        setError(profileError.message);
        return;
      }

      const pendingRow: PendingSignupInsert = {
        trip_id: tripId,
        user_id: user.id,
        phone,
        name: name.trim(),
        ghin_number: ghin.trim() || null,
      };
      const { error: signupError } = await supabase
        .from('pending_signups')
        .upsert(pendingRow, { onConflict: 'trip_id,user_id' });
      if (signupError) {
        setError(signupError.message);
        return;
      }

      const membershipRow: MembershipInsert = {
        trip_id: tripId,
        user_id: user.id,
      };
      const { error: membershipError } = await supabase
        .from('trip_memberships')
        .upsert(membershipRow, { onConflict: 'trip_id,user_id' });
      if (membershipError) {
        setError(membershipError.message);
        return;
      }

      router.push(`/pending?slug=${tripSlug}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="label text-paper/60" htmlFor="name">Name</label>
      <input
        id="name"
        name="name"
        type="text"
        autoComplete="name"
        required
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-full max-w-sm rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none"
      />

      <label className="label text-paper/60" htmlFor="ghin">GHIN number (optional)</label>
      <div className="flex w-full max-w-sm gap-2">
        <input
          id="ghin"
          name="ghin"
          type="text"
          inputMode="numeric"
          value={ghin}
          onChange={(e) => {
            setGhin(e.target.value);
            setGhinStatus({ kind: 'idle' });
          }}
          placeholder="1234567"
          className="flex-1 rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper placeholder:text-paper/30 focus:border-gold focus:outline-none"
        />
        <button
          type="button"
          onClick={fetchGhin}
          disabled={ghinStatus.kind === 'fetching'}
          className="rounded-pill border border-gold/40 bg-navy-2 px-4 py-3 label text-gold hover:bg-gold hover:text-navy disabled:opacity-50"
        >
          {ghinStatus.kind === 'fetching' ? 'FETCHING…' : 'FETCH'}
        </button>
      </div>
      {ghinStatus.kind === 'fetched' ? (
        <p className="max-w-sm text-xs text-aqua">{ghinStatus.label}</p>
      ) : ghinStatus.kind === 'error' ? (
        <p role="alert" className="max-w-sm text-xs text-gold">{ghinStatus.message}</p>
      ) : (
        <p className="max-w-sm text-xs text-paper/50">
          Don&apos;t have one? Leave it blank — your commissioner can set your
          handicap manually.
        </p>
      )}

      <label className="label text-paper/60" htmlFor="handicapIndex">Handicap Index</label>
      <input
        id="handicapIndex"
        name="handicapIndex"
        type="number"
        step="0.1"
        min="-5"
        max="54"
        value={handicapIndex}
        onChange={(e) => setHandicapIndex(e.target.value)}
        placeholder="12.4"
        className="w-full max-w-sm rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper placeholder:text-paper/30 focus:border-gold focus:outline-none"
      />

      {error ? <p role="alert" className="text-sm text-gold">{error}</p> : null}

      <button
        type="submit"
        disabled={pending || !name.trim()}
        className="w-full max-w-sm rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50"
      >
        {pending ? 'SAVING…' : 'CONTINUE'}
      </button>
    </form>
  );
}
