import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { Panel } from '@/components/brand/Panel';
import { NotConfigured } from '@/components/NotConfigured';
import { BalanceAdminView } from './BalanceAdminView';
import type { BalanceLineItemRow } from '@/lib/db/types';

export type LineItemData = Pick<
  BalanceLineItemRow,
  'id' | 'user_id' | 'description' | 'amount_cents' | 'type' | 'status' | 'paid_at' | 'created_at'
>;

export type MemberBalance = {
  userId: string;
  name: string;
  items: LineItemData[];
  totalOwed: number;
  totalPaid: number;
  status: 'PAID' | 'PARTIAL' | 'OPEN';
};

export default async function AdminBalancePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Admin Balance" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminDb = createAdminClient();

  // Verify admin membership
  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  const roles = (memRes.data?.roles as string[] ?? []);
  const isAdmin = roles.some((r) => r === 'trip_admin' || r === 'super_admin');
  if (!memRes.data || !isAdmin) redirect('/admin');

  // Load trip
  const tripRes = await adminDb
    .from('trips')
    .select('id, name')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data;
  if (!trip) notFound();

  // Load all active trip members with their profiles
  const membersRes = await adminDb
    .from('trip_memberships')
    .select('user_id')
    .eq('trip_id', tripIdNum)
    .eq('status', 'active');
  const memberUserIds = (membersRes.data ?? []).map((m) => m.user_id);

  const profilesRes = await adminDb
    .from('user_profiles')
    .select('user_id, name')
    .in('user_id', memberUserIds);
  const nameMap = new Map<string, string>();
  for (const p of profilesRes.data ?? []) nameMap.set(p.user_id, p.name);

  // Load all line items for this trip
  const itemsRes = await adminDb
    .from('balance_line_items')
    .select('id, user_id, description, amount_cents, type, status, paid_at, created_at')
    .eq('trip_id', tripIdNum)
    .order('created_at', { ascending: true });
  const allItems = (itemsRes.data ?? []) as LineItemData[];

  // Group by user
  const itemsByUser = new Map<string, LineItemData[]>();
  for (const userId of memberUserIds) itemsByUser.set(userId, []);
  for (const item of allItems) {
    const list = itemsByUser.get(item.user_id) ?? [];
    list.push(item);
    itemsByUser.set(item.user_id, list);
  }

  // Build per-member summaries
  const members: MemberBalance[] = memberUserIds.map((userId) => {
    const items = itemsByUser.get(userId) ?? [];
    const openDebits = items
      .filter((i) => i.status === 'open' && i.type === 'debit')
      .reduce((s, i) => s + i.amount_cents, 0);
    const credits = items
      .filter((i) => i.type === 'credit')
      .reduce((s, i) => s + i.amount_cents, 0);
    const paidDebits = items
      .filter((i) => i.status === 'paid' && i.type === 'debit')
      .reduce((s, i) => s + i.amount_cents, 0);

    const totalOwed = Math.max(0, openDebits - credits);
    const totalPaid = paidDebits;

    const allDebits = items.filter((i) => i.type === 'debit');
    let memberStatus: MemberBalance['status'] = 'PAID';
    if (totalOwed > 0 && totalPaid === 0) memberStatus = 'OPEN';
    else if (totalOwed > 0 && totalPaid > 0) memberStatus = 'PARTIAL';
    else if (allDebits.length === 0) memberStatus = 'OPEN'; // no items yet

    return {
      userId,
      name: nameMap.get(userId) ?? userId,
      items,
      totalOwed,
      totalPaid,
      status: memberStatus,
    };
  });

  // Aggregate stats
  const totalOwedAll = members.reduce((s, m) => s + m.totalOwed, 0);
  const totalCollectedAll = members.reduce((s, m) => s + m.totalPaid, 0);

  return (
    <Panel variant="dark" className="min-h-dvh">
      <BalanceAdminView
        tripId={tripIdNum}
        tripName={trip.name}
        members={members}
        totalOwed={totalOwedAll}
        totalCollected={totalCollectedAll}
      />
    </Panel>
  );
}
