import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow, TripMembershipRow } from '@/lib/db/types';
import { Panel } from '@/components/brand/Panel';
import { DataChip } from '@/components/brand/DataChip';
import { NotConfigured } from '@/components/NotConfigured';

function formatCents(cents: number): string {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(cents / 100);
}

export default async function PendingPage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  if (!slug) redirect('/');
  if (!isSupabaseConfigured()) return <NotConfigured what="The pending screen" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/join/${slug}`);

  // See SPEC_ISSUES.md — supabase-js v2.103 + our hand-written Database
  // shape resolves some SELECT row types to `never`; cast at the boundary.
  const tripRes = await supabase
    .from('trips')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  const trip = tripRes.data as TripRow | null;
  if (!trip) redirect('/');

  const membershipRes = await supabase
    .from('trip_memberships')
    .select('status')
    .eq('trip_id', trip.id)
    .eq('user_id', user.id)
    .maybeSingle();
  const membership = membershipRes.data as Pick<TripMembershipRow, 'status'> | null;

  // If they've already been activated, bounce to home.
  if (membership?.status === 'active') redirect('/');

  const depositText = trip.deposit_amount_cents
    ? formatCents(trip.deposit_amount_cents)
    : 'TBD';

  const venmoUrl = trip.venmo_handle && trip.deposit_amount_cents
    ? `venmo://paycharge?txn=pay&recipients=${encodeURIComponent(trip.venmo_handle)}&amount=${(trip.deposit_amount_cents / 100).toFixed(2)}&note=${encodeURIComponent(trip.name + ' deposit')}`
    : null;

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <div className="label text-aqua">HOLDING</div>
        <h1 className="text-5xl text-paper md:text-7xl">
          You&apos;re <span className="it text-gold">in line</span>.
        </h1>
        <p className="max-w-prose text-paper/80">
          The commissioner needs to confirm your deposit before you get full access.
        </p>
        <div className="grid grid-cols-1 gap-8 md:grid-cols-2">
          <DataChip label="Deposit" value={depositText} />
          <DataChip label="Trip" value={trip.name} tone="aqua" />
        </div>
        <div className="flex flex-col gap-3 md:max-w-sm">
          {venmoUrl ? (
            <a
              href={venmoUrl}
              className="rounded-pill bg-gold px-4 py-3 text-center label text-navy"
            >
              PAY WITH VENMO
            </a>
          ) : null}
          {trip.applecash_phone ? (
            <a
              href={`sms:${trip.applecash_phone}`}
              className="rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-center label text-paper"
            >
              PAY WITH APPLE CASH
            </a>
          ) : null}
        </div>
        <p className="max-w-prose text-xs text-paper/50">
          Already paid? Sit tight — the commissioner will confirm soon.
        </p>
      </div>
    </Panel>
  );
}
