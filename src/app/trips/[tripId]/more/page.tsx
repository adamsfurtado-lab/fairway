import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { Panel } from '@/components/brand/Panel';
import { SectionHead } from '@/components/brand/SectionHead';

export default async function MorePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="More" />;

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminDb = createAdminClient();
  const memRes = await adminDb
    .from('trip_memberships')
    .select('roles, status, team')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) redirect('/');

  const roles: string[] = ((memRes.data?.roles ?? []) as string[]);
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');

  const tripRes = await adminDb
    .from('trips')
    .select('name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  const trip = tripRes.data;

  const LINKS = [
    { label: 'BALANCE', href: `/trips/${tripId}/balance`, always: true },
    { label: 'FILES', href: `/trips/${tripId}/files`, always: true },
    { label: 'ANNOUNCEMENTS', href: `/trips/${tripId}/announcements`, always: true },
    { label: 'CHAT', href: `/trips/${tripId}/chat`, always: true },
    { label: 'SCHEDULE', href: `/trips/${tripId}/schedule`, always: true },
    { label: 'ADMIN', href: `/admin/trips/${tripIdNum}/members`, always: false, adminOnly: true },
    { label: 'DRAFT TV', href: `/trips/${tripId}/tv/draft`, always: false, adminOnly: true },
  ];

  const visibleLinks = LINKS.filter((l) => l.always || (l.adminOnly && isAdmin));

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10 max-w-sm">
        <SectionHead
          eyebrow={trip ? `${trip.name} ${trip.year}` : 'MORE'}
          title="More"
        />
        <nav className="flex flex-col gap-2">
          {visibleLinks.map((link) => (
            <a
              key={link.label}
              href={link.href}
              className="rounded-card border border-paper/10 bg-navy-2/40 px-4 py-3 label text-paper hover:border-gold/40 hover:text-gold transition-colors"
            >
              {link.label} →
            </a>
          ))}
        </nav>
        <a href="/profile" className="label text-paper/40 hover:text-paper text-xs">
          PROFILE & SETTINGS
        </a>
      </div>
    </Panel>
  );
}
