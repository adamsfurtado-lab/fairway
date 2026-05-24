'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteSession } from '@/lib/sessions/actions';

interface Props {
  sessionId: number;
  tripId: number;
  sessionName: string;
}

export function DeleteSessionButton({ sessionId, tripId, sessionName }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function handleDelete() {
    if (
      !window.confirm(
        `Delete session "${sessionName}"? This will also delete all format groups and matches. This cannot be undone.`,
      )
    ) {
      return;
    }

    startTransition(async () => {
      const result = await deleteSession(sessionId);
      if (!result.ok) {
        alert(`Error: ${result.error}`);
        return;
      }
      router.push(`/admin/trips/${tripId}/sessions`);
    });
  }

  return (
    <button
      type="button"
      onClick={handleDelete}
      disabled={pending}
      className="rounded-pill border border-gold/30 px-4 py-3 label text-gold hover:bg-gold/10 disabled:opacity-50"
    >
      {pending ? 'DELETING…' : 'DELETE SESSION'}
    </button>
  );
}
