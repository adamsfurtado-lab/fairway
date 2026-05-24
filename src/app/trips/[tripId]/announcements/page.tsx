import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import type { AnnouncementRow, AnnouncementTemplateRow } from '@/lib/db/types';
import { AnnouncementFeed } from './AnnouncementFeed';

export type AnnouncementItem = {
  id: number;
  kind: string;
  body: string;
  urgency: string;
  pinned: boolean;
  created_at: string;
  target_team: string | null;
  author_user_id: string | null;
  authorName: string;
};

export type TemplateItem = {
  id: number;
  name: string;
  body: string;
};

export default async function AnnouncementsPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Announcements" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Check active membership
  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status, is_captain, team')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!memRes.data) redirect('/');

  const roles = (memRes.data.roles as string[] | null) ?? [];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  const isCaptain = memRes.data.is_captain as boolean;
  const userTeam = (memRes.data.team as 'A' | 'B' | null) ?? null;
  const canCompose = isAdmin || isCaptain;

  const adminDb = createAdminClient();

  // Load trip for team names
  const tripRes = await adminDb
    .from('trips')
    .select('id, name, year, team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();
  const trip = tripRes.data;

  // Load announcements — pinned first, then reverse chrono
  const annRes = await adminDb
    .from('announcements')
    .select('id, kind, body, urgency, pinned, created_at, target_team, author_user_id')
    .eq('trip_id', tripIdNum)
    .order('pinned', { ascending: false })
    .order('created_at', { ascending: false });

  const rawAnnouncements = (annRes.data ?? []) as Pick<
    AnnouncementRow,
    'id' | 'kind' | 'body' | 'urgency' | 'pinned' | 'created_at' | 'target_team' | 'author_user_id'
  >[];

  // Build author name lookup
  const authorIds = [
    ...new Set(
      rawAnnouncements
        .map((a) => a.author_user_id)
        .filter((id): id is string => id !== null),
    ),
  ];

  const profileMap = new Map<string, string>();
  if (authorIds.length > 0) {
    const profRes = await adminDb
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', authorIds);
    for (const p of (profRes.data ?? [])) {
      profileMap.set(p.user_id, p.name);
    }
  }

  const announcements: AnnouncementItem[] = rawAnnouncements.map((a) => ({
    id: a.id,
    kind: a.kind,
    body: a.body,
    urgency: a.urgency,
    pinned: a.pinned ?? false,
    created_at: a.created_at ?? new Date().toISOString(),
    target_team: a.target_team,
    author_user_id: a.author_user_id,
    authorName: a.author_user_id ? (profileMap.get(a.author_user_id) ?? 'Unknown') : 'System',
  }));

  // Load templates: global (trip_id IS NULL) + trip-specific
  const tplRes = await adminDb
    .from('announcement_templates')
    .select('id, name, body, trip_id')
    .or(`trip_id.eq.${tripIdNum},trip_id.is.null`)
    .order('sort_order', { ascending: true });

  const templates: TemplateItem[] = ((tplRes.data ?? []) as Pick<
    AnnouncementTemplateRow,
    'id' | 'name' | 'body'
  >[]).map((t) => ({
    id: t.id,
    name: t.name,
    body: t.body,
  }));

  return (
    <AnnouncementFeed
      tripId={tripIdNum}
      announcements={announcements}
      templates={templates}
      canCompose={canCompose}
      isAdmin={isAdmin}
      userTeam={userTeam}
      teamAName={trip.team_a_name ?? 'Team A'}
      teamBName={trip.team_b_name ?? 'Team B'}
    />
  );
}
