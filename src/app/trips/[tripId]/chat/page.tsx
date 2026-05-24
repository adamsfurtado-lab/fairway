import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import { ensureChannels, getChannelMessages } from '@/lib/chat/actions';
import type { ChatMessageItem, ChatChannelInfo } from '@/lib/chat/actions';
import { ChatView } from './ChatView';

// Re-export so other modules can import from this page barrel if needed.
export type { ChatChannelInfo } from '@/lib/chat/actions';

export type ChatPageProps = {
  tripId: number;
  teamAName: string;
  teamBName: string;
  userTeam: string | null;
  isAdmin: boolean;
  channels: ChatChannelInfo[];
  initialMessages: ChatMessageItem[];
  initialChannelId: number;
  currentUserId: string;
};

// ── Page ──────────────────────────────────────────────────────────────────────

export default async function ChatPage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Chat" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  const adminDb = createAdminClient();

  // Verify active membership and get team
  const { data: mem } = await adminDb
    .from('trip_memberships')
    .select('roles, status, team, is_captain')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();

  if (!mem) redirect('/');

  const roles = (mem.roles as string[] | null) ?? [];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');
  const userTeam = mem.team as string | null;

  // Load trip for team names
  const { data: trip } = await adminDb
    .from('trips')
    .select('id, team_a_name, team_b_name')
    .eq('id', tripIdNum)
    .maybeSingle();

  if (!trip) notFound();

  // Ensure channels exist (idempotent — safe to call every page load)
  await ensureChannels(tripIdNum);

  // Load channels the user can see
  const { data: rawChannels } = await adminDb
    .from('chat_channels')
    .select('id, kind')
    .eq('trip_id', tripIdNum)
    .order('id', { ascending: true });

  const allChannels = (rawChannels ?? []) as Array<{ id: number; kind: string }>;

  // Filter to channels this user can read:
  //   main: everyone
  //   team_a: team A members (+ admins)
  //   team_b: team B members (+ admins)
  const visibleChannels: ChatChannelInfo[] = allChannels
    .filter((ch) => {
      if (ch.kind === 'main') return true;
      if (isAdmin) return true;
      if (ch.kind === 'team_a' && userTeam === 'A') return true;
      if (ch.kind === 'team_b' && userTeam === 'B') return true;
      return false;
    })
    .map((ch) => ({ id: ch.id, kind: ch.kind as ChatChannelInfo['kind'] }));

  // Default to main channel — notFound() above ensures at least one channel exists.
  const mainChannel =
    visibleChannels.find((ch) => ch.kind === 'main') ?? visibleChannels[0];

  if (!mainChannel) notFound();

  // Load initial messages for the main channel
  const messagesResult = await getChannelMessages(mainChannel.id, 50);
  const initialMessages: ChatMessageItem[] =
    messagesResult.ok ? messagesResult.messages : [];

  return (
    <ChatView
      tripId={tripIdNum}
      teamAName={trip.team_a_name ?? 'Team A'}
      teamBName={trip.team_b_name ?? 'Team B'}
      userTeam={userTeam}
      isAdmin={isAdmin}
      channels={visibleChannels}
      initialMessages={initialMessages}
      initialChannelId={mainChannel.id}
      currentUserId={user.id}
    />
  );
}
