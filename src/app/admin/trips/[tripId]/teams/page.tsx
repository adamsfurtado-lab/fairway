import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, TripMembershipRow, UserProfileRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { TeamsSetupForm } from './TeamsSetupForm';
import type { TeamMember } from './TeamsSetupForm';

export default async function TeamsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Teams" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles: string[] = (memRes.data?.roles ?? []) as string[];
  const isAdmin =
    roles.includes('trip_admin') || roles.includes('super_admin');
  if (!isAdmin) redirect('/admin');

  const adminDb = createAdminClient();

  const tripRes = await adminDb
    .from('trips')
    .select(
      'id, name, year, team_a_name, team_b_name, team_a_color, team_b_color, team_size, imported_from_trip_id',
    )
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<
    TripRow,
    | 'id'
    | 'name'
    | 'year'
    | 'team_a_name'
    | 'team_b_name'
    | 'team_a_color'
    | 'team_b_color'
    | 'team_size'
    | 'imported_from_trip_id'
  > | null;
  if (!trip) notFound();

  // Fetch active members with their profile names.
  const membersRes = await adminDb
    .from('trip_memberships')
    .select('user_id, team, is_captain, roles, status')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active');
  const memberships = (membersRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'team' | 'is_captain' | 'roles' | 'status'
  >[];

  let members: TeamMember[] = [];
  if (memberships.length > 0) {
    const userIds = memberships.map((m) => m.user_id);
    const profilesRes = await adminDb
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', userIds);
    const profiles = (profilesRes.data ?? []) as Pick<UserProfileRow, 'user_id' | 'name'>[];
    const profileByUserId = new Map(profiles.map((p) => [p.user_id, p.name]));

    members = memberships.map((m) => ({
      userId: m.user_id,
      name: profileByUserId.get(m.user_id) ?? 'Unknown',
      team: m.team ?? null,
      isCaptain: m.is_captain,
    }));

    // Sort by name for a consistent display order.
    members.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Resolve the previous trip name if set.
  let importedTripName: string | null = null;
  if (trip.imported_from_trip_id) {
    const prevTripRes = await adminDb
      .from('trips')
      .select('name, year')
      .eq('id', trip.imported_from_trip_id)
      .maybeSingle();
    const prevTrip = prevTripRes.data as Pick<TripRow, 'name' | 'year'> | null;
    if (prevTrip) {
      importedTripName = `${prevTrip.name} ${prevTrip.year}`;
    }
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Teams Setup</>}
          lead="Configure team names, team size, and captains. Use the import button to carry over assignments from a previous trip."
        />

        <TeamsSetupForm
          tripId={tripIdNum}
          trip={{
            teamAName: trip.team_a_name,
            teamBName: trip.team_b_name,
            teamAColor: trip.team_a_color,
            teamBColor: trip.team_b_color,
            teamSize: trip.team_size,
          }}
          members={members}
          importedTripName={importedTripName}
        />

        <a href="/admin" className="label text-aqua hover:text-gold">
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
