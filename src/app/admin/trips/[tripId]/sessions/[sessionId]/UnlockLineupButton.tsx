'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { unlockSessionLineup } from '@/lib/lineup/actions';

interface Props {
  sessionId: number;
  sessionName: string;
}

export function UnlockLineupButton({ sessionId, sessionName }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleUnlock() {
    if (
      !window.confirm(
        `Unlock lineups for "${sessionName}"? This will delete all slotted players and stroke allocations for this session.`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await unlockSessionLineup(sessionId);
      if (!result.ok) {
        alert(`Error: ${result.error}`);
        return;
      }
      router.refresh();
    });
  }

  return (
    <button
      type="button"
      onClick={handleUnlock}
      disabled={pending}
      className="rounded-pill border border-gold/30 px-4 py-3 label text-gold hover:bg-gold/10 disabled:opacity-50"
    >
      {pending ? 'UNLOCKING…' : 'UNLOCK LINEUP'}
    </button>
  );
}
