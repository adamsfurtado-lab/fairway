import { redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { AppShell } from '@/components/shell/AppShell';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';

export default async function HomePage() {
  if (!isSupabaseConfigured()) {
    return (
      <AppShell>
        <Panel variant="dark" className="min-h-dvh flex items-center justify-center">
          <SectionHead
            eyebrow="FAIRWAY"
            title="Not configured"
            lead="Set NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to continue."
          />
        </Panel>
      </AppShell>
    );
  }

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();

  if (!user) {
    // Not logged in — show landing
    return (
      <AppShell>
        <Panel variant="dark" className="min-h-dvh flex items-center justify-center">
          <SectionHead
            eyebrow="FAIRWAY"
            title={<>One cup. <span className="it text-gold">Live.</span></>}
            lead="Sign in or use your invite link to join your trip."
          />
        </Panel>
      </AppShell>
    );
  }

  // Load all active memberships with trip info
  const adminDb = createAdminClient();
  const membershipsRes = await adminDb
    .from('trip_memberships')
    .select('trip_id, roles, trips!inner(id, status, year)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(20);

  const memberships = (membershipsRes.data ?? []) as Array<{
    trip_id: number;
    roles: string[] | null;
    trips: { id: number; status: string; year: number | null };
  }>;

  // Priority: live (highest year) > drafting (highest year) > setup (highest year)
  // Archived trips are excluded from the redirect — admins can still reach /admin
  const statusPriority: Record<string, number> = { live: 3, drafting: 2, setup: 1 };

  const bestMembership = memberships
    .filter((m) => statusPriority[m.trips.status] !== undefined)
    .sort((a, b) => {
      const pa = statusPriority[a.trips.status] ?? 0;
      const pb = statusPriority[b.trips.status] ?? 0;
      if (pb !== pa) return pb - pa; // higher status priority first
      return (b.trips.year ?? 0) - (a.trips.year ?? 0); // then higher year first
    })[0];

  if (bestMembership) {
    redirect(`/trips/${bestMembership.trip_id}`);
  }

  // No non-archived trips — redirect admins to /admin, show pending message otherwise
  const isAdmin = memberships.some(
    (m) =>
      (m.roles ?? []).includes('trip_admin') ||
      (m.roles ?? []).includes('super_admin')
  );

  if (isAdmin) {
    redirect('/admin');
  }

  // No trips — show pending or onboarding state
  return (
    <AppShell>
      <Panel variant="dark" className="min-h-dvh flex items-center justify-center">
        <SectionHead
          eyebrow="FAIRWAY"
          title="You're in"
          lead="Your trip membership is pending approval. Check back soon."
        />
      </Panel>
    </AppShell>
  );
}
