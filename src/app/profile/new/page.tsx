import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import type { TripRow } from '@/lib/db/types';
import { ProfileForm } from './ProfileForm';
import { Panel } from '@/components/brand/Panel';
import { NotConfigured } from '@/components/NotConfigured';

export default async function NewProfilePage({
  searchParams,
}: {
  searchParams: Promise<{ slug?: string }>;
}) {
  const { slug } = await searchParams;
  if (!slug) redirect('/');
  if (!isSupabaseConfigured()) return <NotConfigured what="The profile screen" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect(`/join/${slug}`);

  // See SPEC_ISSUES.md — supabase-js SELECT row-type resolution; cast at boundary.
  const tripRes = await supabase
    .from('trips')
    .select('*')
    .eq('slug', slug)
    .maybeSingle();
  const trip = tripRes.data as TripRow | null;
  if (!trip) redirect('/');

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <div className="label text-aqua">PROFILE</div>
        <h1 className="text-4xl text-paper md:text-6xl">
          Tell us <span className="it text-gold">who you are</span>.
        </h1>
        <ProfileForm
          tripId={trip.id}
          tripName={trip.name}
          tripSlug={slug}
          phone={user.phone ?? ''}
        />
      </div>
    </Panel>
  );
}
