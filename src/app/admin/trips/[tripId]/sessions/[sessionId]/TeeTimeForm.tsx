'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { updateMatchTeeTime } from '@/lib/sessions/actions';

interface Props {
  matchId: number;
  startType: 'sequential' | 'shotgun';
  initialTeeTime: string | null;
  initialShotgunHole: number | null;
}

export function TeeTimeForm({ matchId, startType, initialTeeTime, initialShotgunHole }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [teeTime, setTeeTime] = useState(initialTeeTime ?? '');
  const [shotgunHole, setShotgunHole] = useState(
    initialShotgunHole !== null ? String(initialShotgunHole) : '',
  );
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSaved(false);

    startTransition(async () => {
      const result = await updateMatchTeeTime(matchId, {
        teeTime: startType === 'sequential' ? (teeTime || null) : null,
        shotgunHole: startType === 'shotgun' ? (shotgunHole ? Number(shotgunHole) : null) : null,
      });

      if (!result.ok) {
        setError(result.error);
        return;
      }

      setSaved(true);
      router.refresh();
    });
  }

  const inputClass =
    'rounded-pill border border-paper/20 bg-transparent px-3 py-1.5 text-paper text-sm focus:border-gold focus:outline-none';

  if (startType === 'sequential') {
    return (
      <form onSubmit={handleSave} className="flex items-center gap-2">
        <input
          type="time"
          value={teeTime}
          onChange={(e) => { setTeeTime(e.target.value); setSaved(false); }}
          className={inputClass}
        />
        <button
          type="submit"
          disabled={pending}
          className="label text-xs text-aqua hover:text-gold disabled:opacity-50"
        >
          {pending ? 'SAVING…' : 'SAVE'}
        </button>
        {saved && <span className="text-xs text-paper/40">Saved</span>}
        {error && <span className="text-xs text-gold">{error}</span>}
      </form>
    );
  }

  return (
    <form onSubmit={handleSave} className="flex items-center gap-2">
      <label className="text-sm text-paper/50">Hole</label>
      <input
        type="number"
        min={1}
        max={18}
        value={shotgunHole}
        onChange={(e) => { setShotgunHole(e.target.value); setSaved(false); }}
        placeholder="—"
        className={`${inputClass} w-16`}
      />
      <button
        type="submit"
        disabled={pending}
        className="label text-xs text-aqua hover:text-gold disabled:opacity-50"
      >
        {pending ? 'SAVING…' : 'SAVE'}
      </button>
      {saved && <span className="text-xs text-paper/40">Saved</span>}
      {error && <span className="text-xs text-gold">{error}</span>}
    </form>
  );
}
