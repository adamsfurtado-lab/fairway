import { redirect } from 'next/navigation';
import Link from 'next/link';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, TripMembershipRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { ArchiveTripButton } from './ArchiveTripButton';

// Admin landing: lists the trips the current user admins. Super admin sees
// every trip in their org; trip admin sees only their own trip(s).

function statusBadge(status: string): string {
  const map: Record<string, string> = {
    setup: 'SETUP',
    drafting: 'DRAFTING',
    live: 'LIVE',
    archived: 'ARCHIVED',
  };
  return map[status] ?? status.toUpperCase();
}

export default async function AdminPage() {
  if (!isSupabaseConfigured()) return <NotConfigured what="Admin" />;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const memRes = await supabase
    .from('trip_memberships')
    .select('trip_id, roles, status')
    .eq('user_id', user.id)
    .eq('status', 'active');
  const memberships = (memRes.data ?? []) as Pick<
    TripMembershipRow,
    'trip_id' | 'roles' | 'status'
  >[];

  const adminTripIds = memberships
    .filter((m) => (m.roles ?? []).includes('trip_admin'))
    .map((m) => m.trip_id);

  const superAdminTripIds = memberships
    .filter((m) => (m.roles ?? []).includes('super_admin'))
    .map((m) => m.trip_id);

  // Combine and deduplicate all administerable trip IDs
  const allTripIds = [...new Set([...adminTripIds, ...superAdminTripIds])];

  type TripItem = Pick<TripRow, 'id' | 'name' | 'year' | 'slug' | 'venue' | 'status'>;
  let trips: TripItem[] = [];
  if (allTripIds.length > 0) {
    const tripRes = await supabase
      .from('trips')
      .select('id, name, year, slug, venue, status')
      .in('id', allTripIds)
      .order('year', { ascending: false });
    trips = (tripRes.data ?? []) as TripItem[];
  }

  const superAdminTripSet = new Set(superAdminTripIds);
  const hasSuperAdminTrips = superAdminTripIds.length > 0;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={hasSuperAdminTrips ? 'ADMIN / ORG OVERVIEW' : 'ADMIN / TRIPS'}
          title={<>Your <span className="it">trips</span>.</>}
          lead="Everything you can administer shows up here."
        />
        <ul className="flex flex-col gap-3 max-w-xl">
          {trips.length === 0 ? (
            <li className="text-paper/70">
              No trips yet. Create one to get started.
            </li>
          ) : (
            trips.map((t) => {
              const isArchived = t.status === 'archived';
              const isSuperAdminTrip = superAdminTripSet.has(t.id);
              return (
                <li
                  key={t.id}
                  className={`rounded-card border border-paper/10 bg-navy-2/40 p-4${isArchived ? ' opacity-50' : ''}`}
                >
                  <div className="flex flex-col gap-3">
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <div className="font-display text-2xl text-paper">
                          {t.name}{' '}
                          <span className="text-gold/70 text-lg">{t.year}</span>
                        </div>
                        <span className="text-xs label text-paper/40">
                          {statusBadge(t.status)}
                        </span>
                        {isSuperAdminTrip && (
                          <span className="text-xs label text-gold/70 border border-gold/30 rounded px-1.5 py-0.5">
                            SUPER ADMIN
                          </span>
                        )}
                      </div>
                      <div className="label text-paper/50 mt-1">
                        /{t.slug}{t.venue ? ` · ${t.venue}` : ''}
                      </div>
                    </div>
                    {!isArchived && (
                      <div className="flex flex-wrap gap-5">
                        <a
                          href={`/admin/trips/${t.id}/members`}
                          className="label text-aqua hover:text-gold"
                        >
                          MEMBERS →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/courses`}
                          className="label text-aqua hover:text-gold"
                        >
                          COURSES →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/handicaps`}
                          className="label text-aqua hover:text-gold"
                        >
                          HANDICAPS →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/teams`}
                          className="label text-aqua hover:text-gold"
                        >
                          TEAMS →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/draft`}
                          className="label text-aqua hover:text-gold"
                        >
                          DRAFT →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/sessions`}
                          className="label text-aqua hover:text-gold"
                        >
                          SESSIONS →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/balance`}
                          className="label text-aqua hover:text-gold"
                        >
                          BALANCE →
                        </a>
                        <a
                          href={`/admin/trips/${t.id}/announcements`}
                          className="label text-aqua hover:text-gold"
                        >
                          ANNOUNCE →
                        </a>
                        <ArchiveTripButton tripId={t.id} tripName={t.name} />
                      </div>
                    )}
                  </div>
                </li>
              );
            })
          )}
        </ul>
        <Link
          href="/admin/trips/new"
          className="rounded-pill bg-gold px-4 py-3 text-center label text-navy max-w-sm"
        >
          + NEW TRIP
        </Link>
      </div>
    </Panel>
  );
}
