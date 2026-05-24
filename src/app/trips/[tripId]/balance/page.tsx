import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { Panel } from '@/components/brand/Panel';
import { NotConfigured } from '@/components/NotConfigured';
import { BalancePlayerView } from './BalancePlayerView';
import type { BalanceLineItemRow } from '@/lib/db/types';

export type LineItemDisplay = Pick<
  BalanceLineItemRow,
  'id' | 'description' | 'amount_cents' | 'type' | 'status' | 'paid_at' | 'created_at'
>;

export default async function BalancePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Balance" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminDb = createAdminClient();

  // Verify membership
  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles, status, team')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) redirect('/');

  // Load trip (payment settings + team names)
  const tripRes = await adminDb
    .from('trips')
    .select('id, name, venmo_handle, applecash_phone, team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data;
  if (!trip) notFound();

  // Load this user's line items for the trip
  // Use the user's supabase client so RLS applies (user sees own rows)
  const itemsRes = await supabase
    .from('balance_line_items')
    .select('id, description, amount_cents, type, status, paid_at, created_at')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .order('created_at', { ascending: true });

  const allItems = (itemsRes.data ?? []) as LineItemDisplay[];

  const openItems = allItems.filter((i) => i.status === 'open' && i.type === 'debit');
  const paidItems = allItems.filter((i) => i.status === 'paid');

  const sumOpenDebits = allItems
    .filter((i) => i.status === 'open' && i.type === 'debit')
    .reduce((s, i) => s + i.amount_cents, 0);
  const sumCredits = allItems
    .filter((i) => i.type === 'credit')
    .reduce((s, i) => s + i.amount_cents, 0);
  const totalOwed = Math.max(0, sumOpenDebits - sumCredits);

  // Determine team name
  const team = memRes.data.team as string | null;
  const teamName = team === 'A'
    ? (trip.team_a_name ?? 'Team A')
    : team === 'B'
    ? (trip.team_b_name ?? 'Team B')
    : null;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <BalancePlayerView
        tripId={tripIdNum}
        tripName={trip.name}
        teamName={teamName}
        totalOwed={totalOwed}
        openItems={openItems}
        paidItems={paidItems}
        venmoHandle={trip.venmo_handle}
        applecashPhone={trip.applecash_phone}
      />
    </Panel>
  );
}
