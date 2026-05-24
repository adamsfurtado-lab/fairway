import { notFound, redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type {
  TripRow,
  TripMembershipRow,
  UserProfileRow,
} from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';
import { NotConfigured } from '@/components/NotConfigured';
import { MembersList } from './MembersList';

type MemberRow = {
  user_id: string;
  status: TripMembershipRow['status'];
  roles: string[];
  is_captain: boolean;
  team: TripMembershipRow['team'];
  profile: Pick<UserProfileRow, 'name' | 'phone'> | null;
};

export default async function MembersPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Members" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const tripRes = await supabase
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data as Pick<TripRow, 'id' | 'name' | 'year'> | null;
  if (!trip) notFound();

  const memRes = await supabase
    .from('trip_memberships')
    .select('user_id, status, roles, is_captain, team')
    .eq('trip_id', trip.id);
  const rawMemberships = (memRes.data ?? []) as Pick<
    TripMembershipRow,
    'user_id' | 'status' | 'roles' | 'is_captain' | 'team'
  >[];

  const userIds = rawMemberships.map((m) => m.user_id);
  let profiles: Pick<UserProfileRow, 'user_id' | 'name' | 'phone'>[] = [];
  if (userIds.length > 0) {
    const profRes = await supabase
      .from('user_profiles')
      .select('user_id, name, phone')
      .in('user_id', userIds);
    profiles = (profRes.data ?? []) as typeof profiles;
  }
  const profileByUserId = new Map(profiles.map((p) => [p.user_id, p]));

  const members: MemberRow[] = rawMemberships.map((m) => ({
    user_id: m.user_id,
    status: m.status,
    roles: m.roles ?? [],
    is_captain: m.is_captain,
    team: m.team,
    profile: profileByUserId.get(m.user_id)
      ? {
          name: profileByUserId.get(m.user_id)!.name,
          phone: profileByUserId.get(m.user_id)!.phone,
        }
      : null,
  }));

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <SectionHead
          eyebrow={`ADMIN / ${trip.name.toUpperCase()} ${trip.year}`}
          title={<>Members</>}
          lead="Approve pending signups; grant trip-admin or captain roles."
        />
        <MembersList tripId={trip.id} initialMembers={members} />
        <a
          href="/admin"
          className="label text-aqua hover:text-gold"
        >
          ← BACK TO ADMIN
        </a>
      </div>
    </Panel>
  );
}
