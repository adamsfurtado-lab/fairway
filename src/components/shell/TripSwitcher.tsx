import { createClient } from '@/lib/db/server';
import type { TripRow, TripMembershipRow } from '@/lib/db/types';

/**
 * Shows the active trip name in the top bar. If the user belongs to multiple
 * active trips, renders a <select> for switching (via ?trip=<slug> query).
 * For a single-trip user (the common case), shows a static label — this
 * matches the PRD rule: "hidden for single-trip".
 *
 * v1 doesn't persist a selected trip; downstream routes read the slug from
 * the URL. This component is the starting hook for that wiring.
 *
 * Falls back to a static label if Supabase env vars aren't configured yet,
 * so the rest of the app stays usable during M0/M1 development before the
 * hosted project exists.
 */
export async function TripSwitcher() {
  if (
    !process.env['NEXT_PUBLIC_SUPABASE_URL'] ||
    !process.env['NEXT_PUBLIC_SUPABASE_ANON_KEY']
  ) {
    return <span className="label text-aqua">Rhody Cup II</span>;
  }
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return <span className="label text-aqua">Rhody Cup II</span>;

  const memRes = await supabase
    .from('trip_memberships')
    .select('trip_id, status')
    .eq('user_id', user.id)
    .eq('status', 'active');
  const memberships = (memRes.data ?? []) as Pick<
    TripMembershipRow,
    'trip_id' | 'status'
  >[];
  const tripIds = memberships.map((m) => m.trip_id);

  if (tripIds.length === 0) {
    return <span className="label text-aqua">Fairway</span>;
  }

  const tripRes = await supabase
    .from('trips')
    .select('id, name, year, slug')
    .in('id', tripIds);
  const trips = (tripRes.data ?? []) as Pick<
    TripRow,
    'id' | 'name' | 'year' | 'slug'
  >[];

  if (trips.length <= 1) {
    const t = trips[0];
    return (
      <span className="label text-aqua">
        {t ? `${t.name} ${t.year}` : 'Fairway'}
      </span>
    );
  }

  // Multi-trip: wire up a client switcher. Keeping markup here minimal —
  // real URL rewrite lives when we have per-trip routes in M4+.
  return (
    <select
      defaultValue={trips[0]?.slug}
      className="bg-transparent label text-aqua focus:outline-none"
      aria-label="Switch trip"
    >
      {trips.map((t) => (
        <option key={t.id} value={t.slug} className="text-navy">
          {t.name} {t.year}
        </option>
      ))}
    </select>
  );
}
