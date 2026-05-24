'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { createClient } from '@/lib/db/browser';
import type { DraftStateRow } from '@/lib/db/types';
import type { DraftView } from '@/lib/draft/actions';
import type { PickWithProfile, MemberWithProfile, MatchWithFormat, MatchPlayerData } from '../DraftTV';
import {
  advancePick,
  undoLastReveal,
  setVideoMuted,
  setDraftView,
  initDraftState,
  setRound1Config,
  jumpToPick,
  upsertHypeVideo,
  commitRound1Pick,
} from '@/lib/draft/actions';

// ── Types ─────────────────────────────────────────────────────────────────────

interface TripInfo {
  name: string;
  year: number;
  teamAName: string;
  teamBName: string;
  teamAColor: string;
  teamBColor: string;
}

interface DraftControlProps {
  tripId: number;
  trip: TripInfo;
  initialState: DraftStateRow | null;
  picks: PickWithProfile[];
  members: MemberWithProfile[];
  matches: MatchWithFormat[];
  matchPlayers: MatchPlayerData[];
}

const SKIP_VIEWS: { label: string; value: DraftView }[] = [
  { label: 'Idle', value: 'idle' },
  { label: 'Rosters', value: 'rosters' },
  { label: 'Final Board', value: 'final_board' },
  { label: 'Coin Flip', value: 'coin_flip' },
];

// ── DraftControl ──────────────────────────────────────────────────────────────

export function DraftControl({
  tripId,
  trip,
  initialState,
  picks,
  members,
  matches,
  matchPlayers,
}: DraftControlProps) {
  const [state, setState] = useState<DraftStateRow | null>(initialState);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<Record<string, string>>({});
  const fileInputRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Round 1 pick selections per matchId
  const [selectedTeamA, setSelectedTeamA] = useState<Record<number, string[]>>({});
  const [selectedTeamB, setSelectedTeamB] = useState<Record<number, string[]>>({});

  // Realtime subscription
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`draft_control:trip_${tripId}`)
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

  function runAction(fn: () => Promise<{ ok: boolean; error?: string }>) {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      if (!result.ok && result.error) {
        setError(result.error);
      }
    });
  }

  const currentView = (state?.current_view ?? 'idle') as DraftView;
  const currentPick = picks.find((p) => p.id === state?.current_pick_id);
  const remainingPicks = picks.filter((p) => p.revealedAt === null);
  const allRevealed = remainingPicks.length === 0;

  const isRound1Mode =
    currentView === 'coin_flip' || currentView === 'round1_matchup_reveal';

  // ── Handlers ────────────────────────────────────────────────────────────────

  function handleInit() {
    runAction(() => initDraftState(tripId));
  }

  function handleAdvance() {
    runAction(() => advancePick(tripId));
  }

  function handleUndo() {
    runAction(() => undoLastReveal(tripId));
  }

  function handleMute() {
    const muted = !(state?.video_muted ?? true);
    runAction(() => setVideoMuted(tripId, muted));
  }

  function handleSkipView(view: DraftView) {
    runAction(() => setDraftView(tripId, view));
  }

  function handleJumpToPick(pickId: number) {
    runAction(() => jumpToPick(tripId, pickId));
  }

  function handleCoinFlipWinner(team: 'A' | 'B') {
    runAction(() => setRound1Config(tripId, team));
  }

  function handleCommitPick(matchId: number) {
    const teamAIds = selectedTeamA[matchId] ?? [];
    const teamBIds = selectedTeamB[matchId] ?? [];
    runAction(async () => {
      const result = await commitRound1Pick(tripId, matchId, teamAIds, teamBIds);
      if (!result.ok) return result;
      return setDraftView(tripId, 'round1_matchup_reveal');
    });
  }

  function handleNextMatch() {
    if (state === null) return;
    const currentSlot = state.current_round1_slot ?? 1;
    const nextSlot = currentSlot + 1;
    const nextMatch = matches.find((m) => m.slotNumber === nextSlot);
    if (nextMatch === undefined) return;
    runAction(async () => {
      const res = await setRound1Config(tripId, null, nextMatch.id, nextSlot);
      if (!res.ok) return res;
      return setDraftView(tripId, 'round1_matchup_reveal');
    });
  }

  // Compute which team picks first for a given slot
  function pickerForSlot(slot: number): 'A' | 'B' | null {
    const firstPicker = state?.round1_first_picker_team as 'A' | 'B' | null | undefined;
    if (firstPicker === undefined || firstPicker === null) return null;
    // Odd slots (1, 3, 5) → first_picker; even slots (2, 4) → other team
    const isOdd = slot % 2 === 1;
    if (isOdd) return firstPicker;
    return firstPicker === 'A' ? 'B' : 'A';
  }

  function togglePlayerSelection(
    matchId: number,
    userId: string,
    team: 'A' | 'B',
  ) {
    if (team === 'A') {
      setSelectedTeamA((prev) => {
        const current = prev[matchId] ?? [];
        const next = current.includes(userId)
          ? current.filter((id) => id !== userId)
          : current.length < 2
            ? [...current, userId]
            : current;
        return { ...prev, [matchId]: next };
      });
    } else {
      setSelectedTeamB((prev) => {
        const current = prev[matchId] ?? [];
        const next = current.includes(userId)
          ? current.filter((id) => id !== userId)
          : current.length < 2
            ? [...current, userId]
            : current;
        return { ...prev, [matchId]: next };
      });
    }
  }

  async function handleVideoUpload(userId: string, file: File) {
    setUploadStatus((prev) => ({ ...prev, [userId]: 'Uploading...' }));
    try {
      const supabase = createClient();
      const ext = file.name.split('.').pop() ?? 'mp4';
      const path = `hype-videos/${tripId}/${userId}.${ext}`;

      const { error: uploadErr } = await supabase.storage
        .from('hype-videos')
        .upload(path, file, { upsert: true, contentType: file.type });

      if (uploadErr) {
        setUploadStatus((prev) => ({ ...prev, [userId]: `Error: ${uploadErr.message}` }));
        return;
      }

      const result = await upsertHypeVideo(tripId, userId, path);
      if (!result.ok) {
        setUploadStatus((prev) => ({ ...prev, [userId]: `Error: ${result.error}` }));
        return;
      }

      setUploadStatus((prev) => ({ ...prev, [userId]: 'Uploaded!' }));
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Upload failed';
      setUploadStatus((prev) => ({ ...prev, [userId]: `Error: ${msg}` }));
    }
  }

  // ── Render ───────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-dvh bg-navy text-paper flex flex-col p-4 gap-4 max-w-lg mx-auto pb-20">
      {/* Header */}
      <div className="text-center py-3 border-b border-paper/10">
        <p className="text-gold font-black text-xl tracking-widest uppercase">DRAFT CONTROL</p>
        <p className="text-paper/50 text-sm mt-1">{trip.name} · {trip.year}</p>
      </div>

      {/* Init button if no state */}
      {state === null && (
        <button
          onClick={handleInit}
          disabled={isPending}
          className="w-full py-4 rounded-xl bg-gold text-navy font-black text-lg uppercase tracking-widest disabled:opacity-50"
        >
          INITIALIZE DRAFT
        </button>
      )}

      {/* Current state indicator */}
      {state !== null && (
        <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-1">
          <p className="text-paper/50 text-xs uppercase tracking-widest">Current View</p>
          <p className="text-paper font-bold text-lg uppercase tracking-wide">
            {currentView.replace(/_/g, ' ')}
          </p>
          {currentPick !== undefined && (
            <p className="text-paper/60 text-sm mt-1">
              Pick #{currentPick.revealOrder} — {currentPick.playerName}
            </p>
          )}
        </div>
      )}

      {/* Error display */}
      {error !== null && (
        <div className="rounded-xl bg-red-900/40 border border-red-500/40 p-3 text-red-300 text-sm">
          {error}
        </div>
      )}

      {/* Primary action: REVEAL NEXT */}
      {state !== null && !isRound1Mode && (
        <button
          onClick={handleAdvance}
          disabled={isPending || allRevealed}
          className="w-full py-5 rounded-xl bg-gold text-navy font-black text-2xl uppercase tracking-widest disabled:opacity-40 active:scale-95 transition-transform"
        >
          {allRevealed ? 'ALL REVEALED' : 'REVEAL NEXT'}
        </button>
      )}

      {/* Secondary actions */}
      {state !== null && (
        <div className="flex gap-3">
          <button
            onClick={handleUndo}
            disabled={isPending}
            className="flex-1 py-3 rounded-xl bg-navy-2 border border-paper/20 text-paper font-semibold uppercase tracking-wider text-sm disabled:opacity-40 active:scale-95 transition-transform"
          >
            ↩ UNDO
          </button>
          <button
            onClick={handleMute}
            disabled={isPending}
            className="flex-1 py-3 rounded-xl bg-navy-2 border border-paper/20 text-paper font-semibold uppercase tracking-wider text-sm disabled:opacity-40 active:scale-95 transition-transform"
          >
            {state.video_muted ?? true ? '🔇 UNMUTE' : '🔊 MUTE'}
          </button>
        </div>
      )}

      {/* Skip to view */}
      {state !== null && (
        <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-2">
          <p className="text-paper/50 text-xs uppercase tracking-widest mb-1">Skip to View</p>
          <div className="flex flex-wrap gap-2">
            {SKIP_VIEWS.map((v) => (
              <button
                key={v.value}
                onClick={() => handleSkipView(v.value)}
                disabled={isPending || currentView === v.value}
                className="px-4 py-2 rounded-lg bg-navy border border-paper/20 text-paper text-sm font-medium disabled:opacity-40 disabled:border-gold disabled:text-gold active:scale-95 transition-transform"
              >
                {v.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Pick queue */}
      {state !== null && remainingPicks.length > 0 && (
        <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-2">
          <p className="text-paper/50 text-xs uppercase tracking-widest mb-1">
            Remaining Picks ({remainingPicks.length})
          </p>
          <div className="flex flex-col gap-1 max-h-56 overflow-y-auto">
            {remainingPicks.map((pick) => (
              <button
                key={pick.id}
                onClick={() => handleJumpToPick(pick.id)}
                disabled={isPending || state.current_pick_id === pick.id}
                className="flex items-center gap-3 px-3 py-2 rounded-lg bg-navy border border-paper/10 text-left disabled:border-gold/40 active:scale-[0.98] transition-transform"
              >
                <span className="text-paper/40 text-xs font-mono w-5 shrink-0">
                  {pick.revealOrder}
                </span>
                <span className="text-paper text-sm font-medium flex-1">{pick.playerName}</span>
                <span className="text-paper/40 text-xs uppercase">{pick.team}</span>
                {pick.hypeVideoUrl !== null && (
                  <span className="text-aqua text-xs">▶</span>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Round 1 controls */}
      {state !== null && isRound1Mode && (
        <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-3">
          <p className="text-paper/50 text-xs uppercase tracking-widest">Coin Flip Winner</p>
          <div className="flex gap-3">
            <button
              onClick={() => handleCoinFlipWinner('A')}
              disabled={isPending}
              className="flex-1 py-3 rounded-xl border-2 font-bold uppercase tracking-wider text-sm active:scale-95 transition-transform disabled:opacity-40"
              style={{
                borderColor: trip.teamAColor,
                color: state.round1_first_picker_team === 'A' ? '#0f172a' : trip.teamAColor,
                backgroundColor: state.round1_first_picker_team === 'A' ? trip.teamAColor : 'transparent',
              }}
            >
              {trip.teamAName} WINS
            </button>
            <button
              onClick={() => handleCoinFlipWinner('B')}
              disabled={isPending}
              className="flex-1 py-3 rounded-xl border-2 font-bold uppercase tracking-wider text-sm active:scale-95 transition-transform disabled:opacity-40"
              style={{
                borderColor: trip.teamBColor,
                color: state.round1_first_picker_team === 'B' ? '#0f172a' : trip.teamBColor,
                backgroundColor: state.round1_first_picker_team === 'B' ? trip.teamBColor : 'transparent',
              }}
            >
              {trip.teamBName} WINS
            </button>
          </div>
        </div>
      )}

      {/* Round 1 Picks section */}
      {state !== null && isRound1Mode && (() => {
        const currentMatchId = state.current_round1_match_id;
        const currentSlot = state.current_round1_slot ?? 1;
        const currentMatch = matches.find((m) => m.id === currentMatchId);
        const pickerTeam = pickerForSlot(currentSlot);
        const pickerName =
          pickerTeam === 'A' ? trip.teamAName :
          pickerTeam === 'B' ? trip.teamBName : null;

        const teamAMembers = members.filter((m) => m.team === 'A');
        const teamBMembers = members.filter((m) => m.team === 'B');

        const selA = currentMatchId !== null ? (selectedTeamA[currentMatchId] ?? []) : [];
        const selB = currentMatchId !== null ? (selectedTeamB[currentMatchId] ?? []) : [];

        const hasNextMatch = matches.some((m) => m.slotNumber === currentSlot + 1);

        return (
          <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-3">
            <p className="text-paper/50 text-xs uppercase tracking-widest">Round 1 Picks</p>

            {currentMatch !== undefined && (
              <p className="text-paper font-bold text-sm uppercase tracking-wide">
                MATCH {currentSlot} — {currentMatch.format}
              </p>
            )}

            {pickerName !== null && (
              <div
                className="text-xs font-bold uppercase tracking-widest px-3 py-2 rounded-lg text-center"
                style={{
                  backgroundColor: pickerTeam === 'A' ? `${trip.teamAColor}30` : `${trip.teamBColor}30`,
                  color: pickerTeam === 'A' ? trip.teamAColor : trip.teamBColor,
                  border: `1px solid ${pickerTeam === 'A' ? trip.teamAColor : trip.teamBColor}40`,
                }}
              >
                {pickerName} PICKS FIRST
              </div>
            )}

            {currentMatchId !== null && (
              <>
                {/* Team A checkboxes */}
                <div className="flex flex-col gap-1">
                  <p className="text-xs uppercase tracking-widest font-bold" style={{ color: trip.teamAColor }}>
                    {trip.teamAName}
                  </p>
                  {teamAMembers.map((mem) => (
                    <label
                      key={mem.userId}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg bg-navy border border-paper/10 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selA.includes(mem.userId)}
                        onChange={() => togglePlayerSelection(currentMatchId, mem.userId, 'A')}
                        className="accent-gold w-4 h-4"
                        disabled={!selA.includes(mem.userId) && selA.length >= 2}
                      />
                      <span className="text-paper text-sm flex-1">{mem.name}</span>
                      {mem.isCaptain && <span className="text-gold text-xs">★</span>}
                    </label>
                  ))}
                </div>

                {/* Team B checkboxes */}
                <div className="flex flex-col gap-1">
                  <p className="text-xs uppercase tracking-widest font-bold" style={{ color: trip.teamBColor }}>
                    {trip.teamBName}
                  </p>
                  {teamBMembers.map((mem) => (
                    <label
                      key={mem.userId}
                      className="flex items-center gap-3 px-3 py-2 rounded-lg bg-navy border border-paper/10 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={selB.includes(mem.userId)}
                        onChange={() => togglePlayerSelection(currentMatchId, mem.userId, 'B')}
                        className="accent-gold w-4 h-4"
                        disabled={!selB.includes(mem.userId) && selB.length >= 2}
                      />
                      <span className="text-paper text-sm flex-1">{mem.name}</span>
                      {mem.isCaptain && <span className="text-gold text-xs">★</span>}
                    </label>
                  ))}
                </div>

                {/* Action buttons */}
                <div className="flex gap-3 mt-1">
                  <button
                    onClick={() => handleCommitPick(currentMatchId)}
                    disabled={isPending || selA.length === 0 || selB.length === 0}
                    className="flex-1 py-3 rounded-xl bg-gold text-navy font-black text-sm uppercase tracking-widest disabled:opacity-40 active:scale-95 transition-transform"
                  >
                    COMMIT & REVEAL
                  </button>
                  {hasNextMatch && (
                    <button
                      onClick={handleNextMatch}
                      disabled={isPending}
                      className="flex-1 py-3 rounded-xl bg-navy border border-paper/20 text-paper font-bold text-sm uppercase tracking-widest disabled:opacity-40 active:scale-95 transition-transform"
                    >
                      NEXT MATCH →
                    </button>
                  )}
                </div>
              </>
            )}

            {currentMatchId === null && (
              <p className="text-paper/40 text-sm">No match selected. Use coin flip controls above.</p>
            )}
          </div>
        );
      })()}

      {/* Video upload section */}
      <div className="rounded-xl bg-navy-2 border border-paper/10 p-4 flex flex-col gap-2">
        <p className="text-paper/50 text-xs uppercase tracking-widest mb-1">Hype Videos</p>
        <div className="flex flex-col gap-2 max-h-72 overflow-y-auto">
          {picks.map((pick) => (
            <div
              key={pick.id}
              className="flex items-center gap-3 px-3 py-2 rounded-lg bg-navy border border-paper/10"
            >
              <span className="text-paper text-sm font-medium flex-1 truncate">
                {pick.playerName}
              </span>
              {pick.hypeVideoUrl !== null && (
                <span className="text-aqua text-xs shrink-0">✓ Video</span>
              )}
              <span className="text-paper/40 text-xs shrink-0">
                {uploadStatus[pick.userId] ?? ''}
              </span>
              <label className="shrink-0 cursor-pointer">
                <input
                  type="file"
                  accept="video/*"
                  className="sr-only"
                  ref={(el) => {
                    fileInputRefs.current[pick.userId] = el;
                  }}
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file !== undefined) {
                      void handleVideoUpload(pick.userId, file);
                    }
                  }}
                />
                <span className="px-3 py-1 rounded-lg bg-navy-2 border border-paper/20 text-paper/70 text-xs font-medium uppercase tracking-wider hover:border-gold/50 hover:text-gold transition-colors">
                  {pick.hypeVideoUrl !== null ? 'Replace' : 'Upload'}
                </span>
              </label>
            </div>
          ))}
        </div>
      </div>

      {/* Loading overlay */}
      {isPending && (
        <div className="fixed inset-0 bg-black/20 pointer-events-none flex items-end justify-center pb-8">
          <div className="bg-navy-2 border border-paper/20 rounded-xl px-6 py-3 text-paper/60 text-sm">
            Processing...
          </div>
        </div>
      )}
    </div>
  );
}
