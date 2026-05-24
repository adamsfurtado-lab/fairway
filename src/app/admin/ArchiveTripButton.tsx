'use client';

import { archiveTrip } from '@/lib/trips/actions';

type Props = {
  tripId: number;
  tripName: string;
};

export function ArchiveTripButton({ tripId, tripName }: Props) {
  async function handleArchive() {
    const confirmed = window.confirm(
      `Archive this trip? This cannot be undone.`
    );
    if (!confirmed) return;

    const result = await archiveTrip(tripId);
    if (!result.ok) {
      alert(`Failed to archive "${tripName}": ${result.error}`);
      return;
    }
    window.location.reload();
  }

  return (
    <button
      onClick={handleArchive}
      className="label text-red-400 hover:text-red-300 text-xs"
    >
      END TRIP →
    </button>
  );
}
