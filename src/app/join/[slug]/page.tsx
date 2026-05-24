export const dynamic = 'force-dynamic';

import { notFound } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow } from '@/lib/db/types';
import { JoinForm } from './JoinForm';
import { Panel } from '@/components/brand/Panel';
import { NotConfigured } from '@/components/NotConfigured';

// Invite landing page per SCREENS.md §Auth & onboarding.
// Reads the trip by slug + validates the invite token before rendering the
// phone form. No branding fallback — bad links get a 404.
export default async function JoinPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ t?: string }>;
}) {
  const { slug } = await params;
  const { t: token } = await searchParams;

  if (!isSupabaseConfigured()) return <NotConfigured what="Joining a trip" />;
  const supabase = await createClient();
  // See SPEC_ISSUES.md — supabase-js SELECT row-type resolution; cast at boundary.
  const tripRes = await supabase
    .from('trips')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  const trip = tripRes.data as TripRow | null;

  if (!trip || !trip.invite_enabled || trip.invite_token !== token) {
    notFound();
  }

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <div className="label text-aqua">INVITATION</div>
        <h1 className="text-5xl text-paper md:text-7xl">
          {trip.name} <span className="it text-gold">{trip.year}</span>
          {trip.venue ? (
            <>
              <br />
              <span className="text-3xl opacity-70 md:text-4xl">{trip.venue}</span>
            </>
          ) : null}
        </h1>
        <p className="max-w-prose text-paper/80">
          Enter your phone to get started.
        </p>
        <JoinForm tripSlug={slug} />
        <p className="max-w-prose text-xs text-paper/50">
          By continuing, you agree to the trip commissioner&apos;s terms.
        </p>
      </div>
    </Panel>
  );
}
