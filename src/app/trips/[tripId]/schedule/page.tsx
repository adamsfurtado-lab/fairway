import { notFound, redirect } from 'next/navigation';
import { createClient, createAdminClient, isSupabaseConfigured } from '@/lib/db/server';
import { NotConfigured } from '@/components/NotConfigured';
import type {
  TripRow,
  SessionRow,
  CourseRow,
  AgendaItemRow,
  CarpoolRow,
  CarpoolPassengerRow,
  TripMembershipRow,
  UserProfileRow,
} from '@/lib/db/types';
import { ScheduleView } from './ScheduleView';
import type { AgendaEntry } from './ScheduleView';

export default async function SchedulePage({
  params,
}: {
  params: Promise<{ tripId: string }>;
}) {
  const { tripId } = await params;
  const tripIdNum = Number(tripId);
  if (!Number.isFinite(tripIdNum)) notFound();
  if (!isSupabaseConfigured()) return <NotConfigured what="Schedule" />;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  // Check active membership
  const memRes = await supabase
    .from('trip_memberships')
    .select('roles, status')
    .eq('trip_id', tripIdNum)
    .eq('user_id', user.id)
    .eq('status', 'active')
    .maybeSingle();
  if (!memRes.data) redirect('/');

  const membership = memRes.data as Pick<TripMembershipRow, 'roles' | 'status'>;
  const roles = (membership.roles ?? []) as string[];
  const isAdmin = roles.includes('trip_admin') || roles.includes('super_admin');

  const admin = createAdminClient();

  // Fetch trip
  const tripRes = await admin
    .from('trips')
    .select('id, name, year')
    .eq('id', tripIdNum)
    .maybeSingle();
  if (!tripRes.data) notFound();

  // Fetch sessions ordered by date then sort_order
  const sessionsRes = await admin
    .from('sessions')
    .select('id, trip_id, course_id, name, session_date, start_type, start_time, holes_played, sort_order')
    .eq('trip_id', tripIdNum)
    .order('session_date', { ascending: true })
    .order('sort_order', { ascending: true });
  const sessions = (sessionsRes.data ?? []) as Pick<
    SessionRow,
    'id' | 'trip_id' | 'course_id' | 'name' | 'session_date' | 'start_type' | 'start_time' | 'holes_played'
  >[];

  // Fetch courses for name lookup
  const coursesRes = await admin
    .from('courses')
    .select('id, name')
    .eq('trip_id', tripIdNum);
  const courses = (coursesRes.data ?? []) as Pick<CourseRow, 'id' | 'name'>[];
  const courseMap = new Map(courses.map((c) => [c.id, c.name]));

  // Fetch agenda items
  const agendaRes = await admin
    .from('agenda_items')
    .select('id, trip_id, day_date, start_time, end_time, title, location_text, notes, category, type')
    .eq('trip_id', tripIdNum)
    .order('day_date', { ascending: true })
    .order('start_time', { ascending: true, nullsFirst: true });
  const agendaItems = (agendaRes.data ?? []) as Pick<
    AgendaItemRow,
    'id' | 'trip_id' | 'day_date' | 'start_time' | 'end_time' | 'title' | 'location_text' | 'notes' | 'category' | 'type'
  >[];

  // Fetch carpools for this trip
  const carpoolsRes = await admin
    .from('carpools')
    .select('id, agenda_item_id, trip_id, driver_user_id, capacity, from_location, to_location')
    .eq('trip_id', tripIdNum);
  const carpools = (carpoolsRes.data ?? []) as Pick<
    CarpoolRow,
    'id' | 'agenda_item_id' | 'trip_id' | 'driver_user_id' | 'capacity' | 'from_location' | 'to_location'
  >[];
  const carpoolByAgendaId = new Map(carpools.map((c) => [c.agenda_item_id, c]));
  const carpoolIds = carpools.map((c) => c.id);

  // Fetch all passengers for these carpools
  let passengers: Pick<CarpoolPassengerRow, 'id' | 'carpool_id' | 'user_id' | 'status'>[] = [];
  if (carpoolIds.length > 0) {
    const passRes = await admin
      .from('carpool_passengers')
      .select('id, carpool_id, user_id, status')
      .in('carpool_id', carpoolIds);
    passengers = (passRes.data ?? []) as typeof passengers;
  }
  // Group by carpool id
  const passengersByCarpool = new Map<number, typeof passengers>();
  for (const p of passengers) {
    const list = passengersByCarpool.get(p.carpool_id) ?? [];
    list.push(p);
    passengersByCarpool.set(p.carpool_id, list);
  }

  // Collect all user ids we need profiles for (drivers + passengers)
  const profileUserIds = new Set<string>();
  for (const c of carpools) profileUserIds.add(c.driver_user_id);
  for (const p of passengers) profileUserIds.add(p.user_id);
  const profileUserIdList = Array.from(profileUserIds);

  // Fetch user profiles
  let profiles: Pick<UserProfileRow, 'user_id' | 'name'>[] = [];
  if (profileUserIdList.length > 0) {
    const profileRes = await admin
      .from('user_profiles')
      .select('user_id, name')
      .in('user_id', profileUserIdList);
    profiles = (profileRes.data ?? []) as typeof profiles;
  }
  const profileMap = new Map(profiles.map((p) => [p.user_id, p.name]));

  // ── Build merged AgendaEntry list ────────────────────────────────────────

  const entries: AgendaEntry[] = [];

  // Sessions → 'session' entries
  for (const s of sessions) {
    const holesLabel =
      s.holes_played === 'front_9'
        ? 'FRONT 9'
        : s.holes_played === 'back_9'
          ? 'BACK 9'
          : 'ALL 18';
    const startTypeLabel =
      s.start_type === 'shotgun' ? 'SHOTGUN' : 'SEQUENTIAL';
    const timeStr = s.start_time
      ? s.start_time.slice(0, 5) // 'HH:MM'
      : null;
    entries.push({
      kind: 'session',
      date: s.session_date,
      startTime: timeStr,
      title: s.name,
      subtitle: courseMap.get(s.course_id) ?? null,
      notes: null,
      carpoolId: null,
      driverName: null,
      capacity: null,
      passengerCount: null,
      passengers: [],
      currentUserClaimed: false,
      // Extra data for session cards
      holesLabel,
      startTypeLabel,
    });
  }

  // Agenda items → 'event' or 'carpool' entries
  for (const item of agendaItems) {
    const timeStr = item.start_time ? item.start_time.slice(0, 5) : null;

    if (item.type === 'carpool') {
      const carpool = carpoolByAgendaId.get(item.id);
      if (carpool) {
        const carpoolPassengers = passengersByCarpool.get(carpool.id) ?? [];
        const passengerList = carpoolPassengers.map((p) => ({
          userId: p.user_id,
          name: profileMap.get(p.user_id) ?? 'Unknown',
          status: p.status,
        }));
        const currentUserClaimed = carpoolPassengers.some(
          (p) => p.user_id === user.id,
        );
        entries.push({
          kind: 'carpool',
          date: item.day_date,
          startTime: timeStr,
          title: item.title,
          subtitle: item.location_text,
          notes: item.notes,
          carpoolId: carpool.id,
          driverName: profileMap.get(carpool.driver_user_id) ?? null,
          capacity: carpool.capacity,
          passengerCount: carpoolPassengers.length,
          passengers: passengerList,
          currentUserClaimed,
          holesLabel: null,
          startTypeLabel: null,
          fromLocation: carpool.from_location,
          toLocation: carpool.to_location,
        });
      }
    } else {
      entries.push({
        kind: 'event',
        date: item.day_date,
        startTime: timeStr,
        title: item.title,
        subtitle: item.location_text,
        notes: item.notes,
        carpoolId: null,
        driverName: null,
        capacity: null,
        passengerCount: null,
        passengers: [],
        currentUserClaimed: false,
        holesLabel: null,
        startTypeLabel: null,
      });
    }
  }

  // Sort all entries by date then startTime (null times go last within the day)
  entries.sort((a, b) => {
    if (a.date < b.date) return -1;
    if (a.date > b.date) return 1;
    if (a.startTime === null && b.startTime === null) return 0;
    if (a.startTime === null) return 1;
    if (b.startTime === null) return -1;
    return a.startTime.localeCompare(b.startTime);
  });

  const todayDate = new Date().toISOString().slice(0, 10);

  return (
    <ScheduleView
      tripId={tripIdNum}
      entries={entries}
      currentUserId={user.id}
      isAdmin={isAdmin}
      todayDate={todayDate}
    />
  );
}
