'use client';

import { useEffect, useRef, useState, useCallback } from 'react';
import { createClient } from '@/lib/db/browser';
import type { DraftStateRow } from '@/lib/db/types';
import type { DraftView } from '@/lib/draft/actions';
import { setDraftView } from '@/lib/draft/actions';

// ── Shared types exported for page.tsx ────────────────────────────────────────

export interface PickWithProfile {
  id: number;
  tripId: number;
  userId: string;
  team: string;
  revealOrder: number;
  revealSegment: string;
  segmentHeader: string | null;
  revealedAt: string | null;
  playerName: string;
  hypeVideoUrl: string | null;
}

export interface MemberWithProfile {
  userId: string;
  team: string | null;
  isCaptain: boolean;
  name: string;
}

export interface MatchWithFormat {
  id: number;
  slotNumber: number;
  formatGroupId: number;
  format: string;
  holes: number;
  sessionId: number;
}

export interface MatchPlayerData {
  matchId: number;
  userId: string;
  team: string;
  slotPosition: number;
  playerName: string;
}

// ── DraftTV props ─────────────────────────────────────────────────────────────

interface TripInfo {
  name: string;
  year: number;
  teamAName: string;
  teamBName: string;
  teamAColor: string;
  teamBColor: string;
}

export interface DraftTVProps {
  tripId: number;
  trip: TripInfo;
  initialState: DraftStateRow | null;
  picks: PickWithProfile[];
  members: MemberWithProfile[];
  matches: MatchWithFormat[];
  matchPlayers: MatchPlayerData[];
}

// ── Public Storage URL helper ─────────────────────────────────────────────────

function getPublicUrl(storagePath: string): string {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  return `${supabaseUrl}/storage/v1/object/public/${storagePath}`;
}

// ── IdleView ──────────────────────────────────────────────────────────────────

function IdleView({ trip }: { trip: TripInfo }) {
  return (
    <div className="flex flex-col items-center justify-center h-full min-h-dvh bg-navy select-none">
      <div className="flex flex-col items-center gap-6">
        <h1 className="font-display text-7xl md:text-9xl font-black tracking-widest text-gold uppercase animate-pulse">
          DRAFT NIGHT
        </h1>
        <p className="text-6xl md:text-8xl font-bold text-paper tracking-widest">{trip.year}</p>
        <p className="text-2xl md:text-3xl text-paper/70 tracking-wide uppercase mt-2">{trip.name}</p>
        <div className="flex gap-2 mt-8">
          <span className="w-2 h-2 rounded-full bg-gold/40 animate-bounce [animation-delay:0ms]" />
          <span className="w-2 h-2 rounded-full bg-gold/40 animate-bounce [animation-delay:150ms]" />
          <span className="w-2 h-2 rounded-full bg-gold/40 animate-bounce [animation-delay:300ms]" />
        </div>
        <p className="text-paper/40 text-sm tracking-widest uppercase mt-2">Standing by...</p>
      </div>
    </div>
  );
}

// ── RostersView ───────────────────────────────────────────────────────────────

function RostersView({
  trip,
  picks,
  members,
}: {
  trip: TripInfo;
  picks: PickWithProfile[];
  members: MemberWithProfile[];
}) {
  const teamAMembers = members.filter((m) => m.team === 'A');
  const teamBMembers = members.filter((m) => m.team === 'B');

  // Picks revealed so far, grouped by team
  const revealedA = picks.filter((p) => p.team === 'A' && p.revealedAt !== null);
  const revealedB = picks.filter((p) => p.team === 'B' && p.revealedAt !== null);

  // Captain rows from members
  const captainA = teamAMembers.find((m) => m.isCaptain);
  const captainB = teamBMembers.find((m) => m.isCaptain);

  // Total expected picks per team
  const totalPicksA = picks.filter((p) => p.team === 'A').length;
  const totalPicksB = picks.filter((p) => p.team === 'B').length;

  const unrevealed = (count: number) =>
    Array.from({ length: count }, (_, i) => (
      <div
        key={i}
        className="flex items-center gap-3 px-4 py-3 rounded-lg bg-navy-2/50 border border-paper/10"
      >
        <span className="text-paper/30 text-lg font-mono tracking-widest">???</span>
      </div>
    ));

  const TeamColumn = ({
    teamName,
    teamColor,
    captain,
    revealed,
    totalPicks,
  }: {
    teamName: string;
    teamColor: string;
    captain: MemberWithProfile | undefined;
    revealed: PickWithProfile[];
    totalPicks: number;
  }) => {
    const hiddenCount = Math.max(0, totalPicks - revealed.length);
    return (
      <div className="flex flex-col gap-4 flex-1">
        <div
          className="text-center py-4 rounded-xl text-3xl font-black tracking-widest uppercase"
          style={{ color: teamColor, borderBottom: `3px solid ${teamColor}` }}
        >
          {teamName}
        </div>
        <div className="flex flex-col gap-2">
          {captain && (
            <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-navy-2 border border-gold/40">
              <span className="text-gold text-xl">★</span>
              <span className="text-paper font-semibold text-xl">{captain.name}</span>
              <span className="ml-auto text-gold/60 text-xs uppercase tracking-wider">Captain</span>
            </div>
          )}
          {revealed.map((pick) => (
            <div
              key={pick.id}
              className="flex items-center gap-3 px-4 py-3 rounded-lg bg-navy-2/70 border border-paper/10"
            >
              <span className="text-paper text-xl">{pick.playerName}</span>
              {pick.revealSegment === 'captain' && (
                <span className="ml-auto text-gold/60 text-xs uppercase tracking-wider">Captain</span>
              )}
              {pick.revealSegment === 'returning' && (
                <span className="ml-auto text-aqua/60 text-xs uppercase tracking-wider">Returning</span>
              )}
            </div>
          ))}
          {unrevealed(hiddenCount)}
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-dvh bg-navy p-8 flex flex-col gap-6">
      <h2 className="text-center text-4xl font-black text-gold tracking-widest uppercase">
        TEAM ROSTERS
      </h2>
      <div className="flex gap-6 flex-1">
        <TeamColumn
          teamName={trip.teamAName}
          teamColor={trip.teamAColor}
          captain={captainA}
          revealed={revealedA}
          totalPicks={totalPicksA}
        />
        <div className="w-px bg-paper/10" />
        <TeamColumn
          teamName={trip.teamBName}
          teamColor={trip.teamBColor}
          captain={captainB}
          revealed={revealedB}
          totalPicks={totalPicksB}
        />
      </div>
    </div>
  );
}

// ── HypeVideoView ─────────────────────────────────────────────────────────────

function HypeVideoView({
  tripId,
  state,
  picks,
  trip,
}: {
  tripId: number;
  state: DraftStateRow;
  picks: PickWithProfile[];
  trip: TripInfo;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [transitioning, setTransitioning] = useState(false);

  const currentPick = picks.find((p) => p.id === state.current_pick_id);
  const pickNumber =
    currentPick !== undefined
      ? picks.filter((p) => p.revealedAt !== null || p.id === currentPick.id).length
      : 0;

  const videoUrl =
    currentPick?.hypeVideoUrl != null ? getPublicUrl(currentPick.hypeVideoUrl) : null;

  const handleVideoEnd = useCallback(async () => {
    if (transitioning) return;
    setTransitioning(true);
    await setDraftView(tripId, 'pick_reveal_card');
  }, [tripId, transitioning]);

  // Autoplay when pick changes
  useEffect(() => {
    setTransitioning(false);
    if (videoRef.current) {
      videoRef.current.currentTime = 0;
      videoRef.current.play().catch(() => {
        // Autoplay blocked — still show card
      });
    }
  }, [state.current_pick_id]);

  const teamName =
    currentPick?.team === 'A' ? trip.teamAName : trip.teamBName;
  const teamColor =
    currentPick?.team === 'A' ? trip.teamAColor : trip.teamBColor;

  return (
    <div className="relative min-h-dvh bg-black overflow-hidden">
      {videoUrl !== null && (
        <video
          ref={videoRef}
          src={videoUrl}
          className="absolute inset-0 w-full h-full object-cover"
          autoPlay
          muted={state.video_muted ?? true}
          playsInline
          onEnded={handleVideoEnd}
        />
      )}
      {/* Lower-third overlay */}
      <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/90 to-transparent pt-16 pb-8 px-10">
        <div
          className="w-16 h-1 rounded-full mb-3"
          style={{ backgroundColor: teamColor }}
        />
        <p className="text-paper/60 text-sm uppercase tracking-widest mb-1">
          PICK #{pickNumber} · {currentPick?.segmentHeader ?? currentPick?.revealSegment ?? ''}
        </p>
        <p className="text-paper text-5xl font-black tracking-wide">
          {currentPick?.playerName ?? ''}
        </p>
        <p className="text-lg font-semibold mt-1" style={{ color: teamColor }}>
          {teamName}
        </p>
      </div>
    </div>
  );
}

// ── RevealCardView ────────────────────────────────────────────────────────────

function RevealCardView({
  state,
  picks,
  trip,
}: {
  state: DraftStateRow;
  picks: PickWithProfile[];
  trip: TripInfo;
}) {
  const currentPick = picks.find((p) => p.id === state.current_pick_id);
  const pickNumber =
    currentPick !== undefined
      ? picks.filter((p) => p.revealedAt !== null || p.id === currentPick.id).length
      : 0;

  const isTeamA = currentPick?.team === 'A';
  const teamName = isTeamA ? trip.teamAName : trip.teamBName;
  const teamColor = isTeamA ? trip.teamAColor : trip.teamBColor;
  const bgClass = isTeamA ? 'bg-navy-2' : 'bg-navy';
  const accentColor = isTeamA ? '#C9A84C' : '#7DD3E8'; // gold vs aqua fallbacks

  return (
    <div
      className={`relative min-h-dvh ${bgClass} overflow-hidden flex flex-col items-center justify-center`}
    >
      {/* Animated gradient background */}
      <div
        className="absolute inset-0 opacity-20"
        style={{
          background: `radial-gradient(ellipse at 50% 50%, ${teamColor}40 0%, transparent 70%)`,
          animation: 'pulse 3s ease-in-out infinite',
        }}
      />

      {/* Top-right pick label */}
      <div className="absolute top-8 right-8 text-right">
        <p className="text-paper/50 text-sm uppercase tracking-widest">
          PICK #{pickNumber}
        </p>
        {(currentPick?.segmentHeader ?? currentPick?.revealSegment) !== undefined && (
          <p className="text-paper/40 text-xs uppercase tracking-wider mt-0.5">
            {currentPick?.segmentHeader ?? currentPick?.revealSegment}
          </p>
        )}
      </div>

      {/* Color bar top */}
      <div
        className="absolute top-0 left-0 right-0 h-2"
        style={{ backgroundColor: teamColor }}
      />

      {/* Main content */}
      <div className="relative z-10 flex flex-col items-center gap-6 px-8 text-center">
        <p
          className="text-xl font-semibold uppercase tracking-widest"
          style={{ color: accentColor }}
        >
          {teamName}
        </p>
        <h1 className="font-display text-8xl md:text-[10rem] font-black text-paper leading-none tracking-tight">
          {currentPick?.playerName ?? ''}
        </h1>
      </div>

      {/* Bottom color bar */}
      <div
        className="absolute bottom-0 left-0 right-0 h-2"
        style={{ backgroundColor: teamColor }}
      />
    </div>
  );
}

// ── FinalBoardView ────────────────────────────────────────────────────────────

function FinalBoardView({
  trip,
  picks,
  members,
}: {
  trip: TripInfo;
  picks: PickWithProfile[];
  members: MemberWithProfile[];
}) {
  const teamARevealed = picks
    .filter((p) => p.team === 'A' && p.revealedAt !== null)
    .sort((a, b) => a.revealOrder - b.revealOrder);
  const teamBRevealed = picks
    .filter((p) => p.team === 'B' && p.revealedAt !== null)
    .sort((a, b) => a.revealOrder - b.revealOrder);

  const captainA = members.find((m) => m.team === 'A' && m.isCaptain);
  const captainB = members.find((m) => m.team === 'B' && m.isCaptain);

  const PlayerRow = ({
    name,
    isCaptain,
  }: {
    name: string;
    isCaptain: boolean;
  }) => (
    <div className="flex items-center gap-3 px-5 py-3 rounded-lg bg-navy-2/60 border border-paper/10">
      {isCaptain && <span className="text-gold">★</span>}
      <span className="text-paper text-xl font-semibold">{name}</span>
    </div>
  );

  return (
    <div className="min-h-dvh bg-navy flex flex-col items-center p-8 gap-8">
      <h1 className="text-5xl font-black text-gold tracking-widest uppercase animate-pulse">
        DRAFT COMPLETE
      </h1>
      <div className="flex gap-8 w-full max-w-5xl">
        {/* Team A */}
        <div className="flex-1 flex flex-col gap-3">
          <h2
            className="text-3xl font-black tracking-widest uppercase text-center pb-3"
            style={{ color: trip.teamAColor, borderBottom: `3px solid ${trip.teamAColor}` }}
          >
            {trip.teamAName}
          </h2>
          {captainA && <PlayerRow name={captainA.name} isCaptain />}
          {teamARevealed
            .filter((p) => p.revealSegment !== 'captain')
            .map((p) => (
              <PlayerRow key={p.id} name={p.playerName} isCaptain={false} />
            ))}
        </div>
        <div className="w-px bg-paper/10" />
        {/* Team B */}
        <div className="flex-1 flex flex-col gap-3">
          <h2
            className="text-3xl font-black tracking-widest uppercase text-center pb-3"
            style={{ color: trip.teamBColor, borderBottom: `3px solid ${trip.teamBColor}` }}
          >
            {trip.teamBName}
          </h2>
          {captainB && <PlayerRow name={captainB.name} isCaptain />}
          {teamBRevealed
            .filter((p) => p.revealSegment !== 'captain')
            .map((p) => (
              <PlayerRow key={p.id} name={p.playerName} isCaptain={false} />
            ))}
        </div>
      </div>
    </div>
  );
}

// ── CoinFlipView ──────────────────────────────────────────────────────────────

function CoinFlipView({
  state,
  trip,
}: {
  state: DraftStateRow;
  trip: TripInfo;
}) {
  const [flipping, setFlipping] = useState(true);
  const [showResult, setShowResult] = useState(false);

  useEffect(() => {
    setFlipping(true);
    setShowResult(false);
    const t = setTimeout(() => {
      setFlipping(false);
      setShowResult(true);
    }, 3000);
    return () => clearTimeout(t);
  }, [state.round1_first_picker_team]);

  const winner = state.round1_first_picker_team;
  const winnerName =
    winner === 'A'
      ? trip.teamAName
      : winner === 'B'
        ? trip.teamBName
        : null;
  const winnerColor =
    winner === 'A' ? trip.teamAColor : winner === 'B' ? trip.teamBColor : '#C9A84C';

  return (
    <div className="min-h-dvh bg-navy flex flex-col items-center justify-center gap-10 select-none">
      <h1 className="text-5xl font-black text-gold tracking-widest uppercase">COIN FLIP</h1>

      {/* Coin */}
      <div
        className="w-40 h-40 rounded-full border-4 flex items-center justify-center text-5xl font-black"
        style={{
          borderColor: winnerColor,
          backgroundColor: flipping ? '#C9A84C' : winnerColor,
          animation: flipping ? 'spin 0.4s linear infinite' : 'none',
          transition: 'background-color 0.5s',
        }}
      >
        {flipping ? '⊙' : winner ?? '?'}
      </div>

      {showResult && winnerName !== null && (
        <div className="flex flex-col items-center gap-3 animate-fade-in">
          <p className="text-paper/60 text-lg uppercase tracking-widest">WON THE FLIP</p>
          <p
            className="text-5xl font-black tracking-widest uppercase"
            style={{ color: winnerColor }}
          >
            {winnerName}
          </p>
          <p className="text-paper/50 text-sm uppercase tracking-wider">PICKS FIRST IN ROUND 1</p>
        </div>
      )}

      {showResult && winnerName === null && (
        <p className="text-paper/40 text-xl uppercase tracking-widest">Awaiting result...</p>
      )}
    </div>
  );
}

// ── Round1RevealView ──────────────────────────────────────────────────────────

function Round1RevealView({
  state,
  matches,
  trip,
  matchPlayers,
  members: _members,
}: {
  state: DraftStateRow;
  matches: MatchWithFormat[];
  trip: TripInfo;
  matchPlayers: MatchPlayerData[];
  members: MemberWithProfile[];
}) {
  const [allMatchupsOpen, setAllMatchupsOpen] = useState(false);

  const match = matches.find((m) => m.id === state.current_round1_match_id);
  const slot = state.current_round1_slot ?? match?.slotNumber ?? null;

  const currentMatchPlayers = match !== undefined
    ? matchPlayers.filter((mp) => mp.matchId === match.id)
    : [];
  const teamAPlayers = currentMatchPlayers.filter((mp) => mp.team === 'A').sort((a, b) => a.slotPosition - b.slotPosition);
  const teamBPlayers = currentMatchPlayers.filter((mp) => mp.team === 'B').sort((a, b) => a.slotPosition - b.slotPosition);

  return (
    <div className="min-h-dvh bg-navy flex flex-col items-center justify-center gap-8 p-8">
      <h1 className="text-4xl font-black text-gold tracking-widest uppercase">ROUND 1 MATCHUPS</h1>

      {match !== undefined ? (
        <div className="bg-navy-2 rounded-2xl border border-paper/10 p-10 flex flex-col items-center gap-6 w-full max-w-3xl">
          <p className="text-paper/50 text-sm uppercase tracking-widest">
            ROUND 1 — MATCH {slot ?? match.slotNumber}
          </p>
          <p className="text-2xl font-bold text-paper">{match.format}</p>
          <p className="text-paper/40 text-sm">{match.holes} holes</p>

          {/* Team columns */}
          <div className="flex items-start gap-8 w-full justify-center mt-4">
            {/* Team A */}
            <div className="flex-1 flex flex-col items-center gap-3">
              <p className="text-xl font-black tracking-widest uppercase" style={{ color: trip.teamAColor }}>
                {trip.teamAName}
              </p>
              {teamAPlayers.length > 0 ? (
                teamAPlayers.map((mp) => (
                  <div
                    key={mp.userId}
                    className="w-full text-center px-4 py-3 rounded-xl bg-navy border border-paper/10"
                  >
                    <span className="text-paper text-xl font-bold">{mp.playerName}</span>
                  </div>
                ))
              ) : (
                <div className="text-paper/30 text-lg font-mono tracking-widest">TBD</div>
              )}
            </div>

            <div className="text-paper/40 text-2xl font-black self-center">VS</div>

            {/* Team B */}
            <div className="flex-1 flex flex-col items-center gap-3">
              <p className="text-xl font-black tracking-widest uppercase" style={{ color: trip.teamBColor }}>
                {trip.teamBName}
              </p>
              {teamBPlayers.length > 0 ? (
                teamBPlayers.map((mp) => (
                  <div
                    key={mp.userId}
                    className="w-full text-center px-4 py-3 rounded-xl bg-navy border border-paper/10"
                  >
                    <span className="text-paper text-xl font-bold">{mp.playerName}</span>
                  </div>
                ))
              ) : (
                <div className="text-paper/30 text-lg font-mono tracking-widest">TBD</div>
              )}
            </div>
          </div>

          {/* Stroke allocation placeholder */}
          <div className="w-full border-t border-paper/10 pt-4 mt-2">
            <p className="text-center text-paper/30 text-xs uppercase tracking-widest">
              Stroke allocation: computed live
            </p>
          </div>
        </div>
      ) : (
        <div className="bg-navy-2 rounded-2xl border border-paper/10 p-10 flex flex-col items-center gap-4 w-full max-w-2xl">
          <p className="text-paper/40 text-xl uppercase tracking-widest">
            {slot !== null ? `Match ${slot}` : 'Awaiting matchup...'}
          </p>
        </div>
      )}

      {/* ALL MATCHUPS collapsible section */}
      <div className="w-full max-w-3xl">
        <button
          onClick={() => setAllMatchupsOpen((v) => !v)}
          className="w-full flex items-center justify-between px-5 py-3 rounded-xl bg-navy-2 border border-paper/10 text-paper/50 text-xs uppercase tracking-widest hover:border-paper/20 transition-colors"
        >
          <span>ALL MATCHUPS</span>
          <span>{allMatchupsOpen ? '▲' : '▼'}</span>
        </button>
        {allMatchupsOpen && (
          <div className="mt-2 flex flex-col gap-2">
            {matches.map((m) => {
              const mPlayers = matchPlayers.filter((mp) => mp.matchId === m.id);
              const aNames = mPlayers.filter((mp) => mp.team === 'A').map((mp) => mp.playerName);
              const bNames = mPlayers.filter((mp) => mp.team === 'B').map((mp) => mp.playerName);
              const isActive = m.id === state.current_round1_match_id;
              return (
                <div
                  key={m.id}
                  className={`rounded-xl border px-5 py-3 flex items-center gap-4 ${isActive ? 'border-gold/50 bg-navy-2' : 'border-paper/10 bg-navy-2/50'}`}
                >
                  <span className={`text-xs uppercase tracking-widest w-14 shrink-0 ${isActive ? 'text-gold' : 'text-paper/30'}`}>
                    M{m.slotNumber}
                  </span>
                  <span className="text-paper/50 text-xs flex-1 truncate">{m.format} · {m.holes}h</span>
                  <span className="text-sm font-medium" style={{ color: trip.teamAColor }}>
                    {aNames.length > 0 ? aNames.join(' / ') : 'TBD'}
                  </span>
                  <span className="text-paper/30 text-xs">vs</span>
                  <span className="text-sm font-medium" style={{ color: trip.teamBColor }}>
                    {bNames.length > 0 ? bNames.join(' / ') : 'TBD'}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

// ── DraftTV (main) ────────────────────────────────────────────────────────────

export function DraftTV({
  tripId,
  trip,
  initialState,
  picks,
  members,
  matches,
  matchPlayers: initialMatchPlayers,
}: DraftTVProps) {
  const [state, setState] = useState<DraftStateRow | null>(initialState);
  const [matchPlayers, setMatchPlayers] = useState<MatchPlayerData[]>(initialMatchPlayers);

  // Supabase Realtime subscription to draft_state
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`draft_state:trip_${tripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'draft_state',
          filter: `trip_id=eq.${tripId}`,
        },
        (payload) => {
          const newRow = payload.new as DraftStateRow;
          if (newRow && typeof newRow.id === 'number') {
            setState(newRow);
          }
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tripId]);

  // Supabase Realtime subscription to match_players — re-query on any change
  useEffect(() => {
    const matchIds = matches.map((m) => m.id);
    if (matchIds.length === 0) return;

    // Build a profile map from the members list for name resolution
    const memberNameMap = new Map<string, string>();
    for (const mem of members) {
      memberNameMap.set(mem.userId, mem.name);
    }

    async function refreshMatchPlayers() {
      const supabase = createClient();
      const { data } = await supabase
        .from('match_players')
        .select('match_id, user_id, team, slot_position')
        .in('match_id', matchIds);

      const rows = (data ?? []) as Array<{
        match_id: number;
        user_id: string;
        team: string;
        slot_position: number;
      }>;

      setMatchPlayers(
        rows.map((r) => ({
          matchId: r.match_id,
          userId: r.user_id,
          team: r.team,
          slotPosition: r.slot_position,
          playerName: memberNameMap.get(r.user_id) ?? r.user_id,
        })),
      );
    }

    const supabase = createClient();
    const channel = supabase
      .channel(`match_players:trip_${tripId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'match_players',
        },
        () => {
          void refreshMatchPlayers();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [tripId, matches, members]);

  // Prefetch next 2 hype video URLs
  const currentPickIndex = state?.current_pick_id !== null
    ? picks.findIndex((p) => p.id === state?.current_pick_id)
    : -1;

  useEffect(() => {
    const nextPicks = picks.slice(currentPickIndex + 1, currentPickIndex + 3);
    for (const pick of nextPicks) {
      if (pick.hypeVideoUrl !== null) {
        const url = getPublicUrl(pick.hypeVideoUrl);
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = url;
        link.as = 'video';
        document.head.appendChild(link);
      }
    }
  }, [currentPickIndex, picks]);

  const view = (state?.current_view ?? 'idle') as DraftView;

  return (
    <div className="min-h-dvh bg-navy overflow-hidden">
      {view === 'idle' && <IdleView trip={trip} />}
      {view === 'rosters' && (
        <RostersView trip={trip} picks={picks} members={members} />
      )}
      {view === 'pick_hype_video' && state !== null && (
        <HypeVideoView tripId={tripId} state={state} picks={picks} trip={trip} />
      )}
      {view === 'pick_reveal_card' && state !== null && (
        <RevealCardView state={state} picks={picks} trip={trip} />
      )}
      {view === 'final_board' && (
        <FinalBoardView trip={trip} picks={picks} members={members} />
      )}
      {view === 'coin_flip' && state !== null && (
        <CoinFlipView state={state} trip={trip} />
      )}
      {view === 'round1_matchup_reveal' && state !== null && (
        <Round1RevealView
          state={state}
          matches={matches}
          trip={trip}
          matchPlayers={matchPlayers}
          members={members}
        />
      )}
    </div>
  );
}
