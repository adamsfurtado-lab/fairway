'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  saveTeamsConfig,
  setCaptain,
  importTeamsFromPrevioustrip,
} from '@/lib/teams/actions';

export type TeamMember = {
  userId: string;
  name: string;
  team: string | null;
  isCaptain: boolean;
};

export type TeamsSetupFormProps = {
  tripId: number;
  trip: {
    teamAName: string;
    teamBName: string;
    teamAColor: string;
    teamBColor: string;
    teamSize: number | null;
  };
  members: TeamMember[];
  importedTripName: string | null;
};

export function TeamsSetupForm({
  tripId,
  trip,
  members,
  importedTripName,
}: TeamsSetupFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [teamAName, setTeamAName] = useState(trip.teamAName);
  const [teamBName, setTeamBName] = useState(trip.teamBName);
  const [teamSize, setTeamSize] = useState(String(trip.teamSize ?? ''));

  // Resolve current captains from members list.
  const currentCaptainA =
    members.find((m) => m.team === 'A' && m.isCaptain)?.userId ?? '';
  const currentCaptainB =
    members.find((m) => m.team === 'B' && m.isCaptain)?.userId ?? '';

  const [captainA, setCaptainAState] = useState(currentCaptainA);
  const [captainB, setCaptainBState] = useState(currentCaptainB);

  const [saveStatus, setSaveStatus] = useState<'idle' | 'saving' | 'ok' | 'error'>('idle');
  const [saveError, setSaveError] = useState<string | null>(null);

  const [importStatus, setImportStatus] = useState<'idle' | 'loading' | 'ok' | 'error'>('idle');
  const [importMessage, setImportMessage] = useState<string | null>(null);

  // Candidates for captain dropdowns.
  // Show team-assigned members first; fall back to all active members if none assigned.
  const teamAMembers = members.filter((m) => m.team === 'A');
  const teamBMembers = members.filter((m) => m.team === 'B');
  const captainAOptions = teamAMembers.length > 0 ? teamAMembers : members;
  const captainBOptions = teamBMembers.length > 0 ? teamBMembers : members;

  function handleImport() {
    setImportStatus('loading');
    setImportMessage(null);
    startTransition(async () => {
      const res = await importTeamsFromPrevioustrip(tripId);
      if (res.ok) {
        setImportStatus('ok');
        setImportMessage(`Imported ${res.imported} player${res.imported === 1 ? '' : 's'} from ${importedTripName}.`);
        router.refresh();
      } else {
        setImportStatus('error');
        setImportMessage(res.error);
      }
    });
  }

  function handleSave() {
    const sizeNum = parseInt(teamSize, 10);
    if (!teamAName.trim() || !teamBName.trim()) {
      setSaveStatus('error');
      setSaveError('Both team names are required.');
      return;
    }
    if (!teamSize || isNaN(sizeNum) || sizeNum < 1) {
      setSaveStatus('error');
      setSaveError('Team size must be a positive number.');
      return;
    }

    setSaveStatus('saving');
    setSaveError(null);

    startTransition(async () => {
      const configRes = await saveTeamsConfig(tripId, {
        teamAName,
        teamBName,
        teamSize: sizeNum,
      });
      if (!configRes.ok) {
        setSaveStatus('error');
        setSaveError(configRes.error);
        return;
      }

      // Set captain A if selected and changed.
      if (captainA && captainA !== currentCaptainA) {
        const capARes = await setCaptain(tripId, 'A', captainA);
        if (!capARes.ok) {
          setSaveStatus('error');
          setSaveError(capARes.error);
          return;
        }
      }

      // Set captain B if selected and changed.
      if (captainB && captainB !== currentCaptainB) {
        const capBRes = await setCaptain(tripId, 'B', captainB);
        if (!capBRes.ok) {
          setSaveStatus('error');
          setSaveError(capBRes.error);
          return;
        }
      }

      setSaveStatus('ok');
      router.refresh();
    });
  }

  const inputClass =
    'w-full rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none';
  const selectClass =
    'w-full rounded-pill border border-paper/20 bg-navy px-4 py-3 text-paper focus:border-gold focus:outline-none';

  return (
    <div className="flex flex-col gap-8 max-w-4xl">
      {/* Import button */}
      {importedTripName && (
        <div className="flex flex-col gap-2">
          <button
            type="button"
            onClick={handleImport}
            disabled={isPending}
            className="rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50 self-start"
          >
            {importStatus === 'loading' ? 'IMPORTING…' : `IMPORT FROM ${importedTripName.toUpperCase()}`}
          </button>
          {importMessage && (
            <p
              className={`text-sm ${importStatus === 'ok' ? 'text-aqua' : 'text-red-400'}`}
            >
              {importMessage}
            </p>
          )}
        </div>
      )}

      {/* Team size (shared) */}
      <div className="flex flex-col gap-2 max-w-xs">
        <label className="label text-paper/50">PLAYERS PER TEAM</label>
        <input
          type="number"
          min={1}
          value={teamSize}
          onChange={(e) => setTeamSize(e.target.value)}
          placeholder="e.g. 6"
          className={inputClass}
        />
      </div>

      {/* Two team cards side-by-side */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Team A */}
        <div className="rounded-card border border-paper/10 bg-navy-2/40 p-6 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div
              className="h-5 w-5 rounded-full shrink-0 ring-1 ring-paper/20"
              style={{ backgroundColor: trip.teamAColor || '#3b82f6' }}
              title={trip.teamAColor || 'No color set'}
            />
            <span className="label text-paper/50">TEAM A COLOR</span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/50">TEAM NAME</label>
            <input
              type="text"
              value={teamAName}
              onChange={(e) => setTeamAName(e.target.value)}
              placeholder="Blue"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/50">CAPTAIN</label>
            <select
              value={captainA}
              onChange={(e) => setCaptainAState(e.target.value)}
              className={selectClass}
            >
              <option value="">— Select captain —</option>
              {captainAOptions.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {teamAMembers.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="label text-paper/40">MEMBERS · {teamAMembers.length}</span>
              <ul className="flex flex-col gap-1">
                {teamAMembers.map((m) => (
                  <li key={m.userId} className="text-sm text-paper/70 flex items-center gap-2">
                    {m.isCaptain && (
                      <span className="label text-gold text-xs">C</span>
                    )}
                    {m.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* Team B */}
        <div className="rounded-card border border-paper/10 bg-navy-2/40 p-6 flex flex-col gap-5">
          <div className="flex items-center gap-3">
            <div
              className="h-5 w-5 rounded-full shrink-0 ring-1 ring-paper/20"
              style={{ backgroundColor: trip.teamBColor || '#ef4444' }}
              title={trip.teamBColor || 'No color set'}
            />
            <span className="label text-paper/50">TEAM B COLOR</span>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/50">TEAM NAME</label>
            <input
              type="text"
              value={teamBName}
              onChange={(e) => setTeamBName(e.target.value)}
              placeholder="Red"
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/50">CAPTAIN</label>
            <select
              value={captainB}
              onChange={(e) => setCaptainBState(e.target.value)}
              className={selectClass}
            >
              <option value="">— Select captain —</option>
              {captainBOptions.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.name}
                </option>
              ))}
            </select>
          </div>

          {teamBMembers.length > 0 && (
            <div className="flex flex-col gap-1">
              <span className="label text-paper/40">MEMBERS · {teamBMembers.length}</span>
              <ul className="flex flex-col gap-1">
                {teamBMembers.map((m) => (
                  <li key={m.userId} className="text-sm text-paper/70 flex items-center gap-2">
                    {m.isCaptain && (
                      <span className="label text-gold text-xs">C</span>
                    )}
                    {m.name}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </div>

      {/* Unassigned members */}
      {members.filter((m) => !m.team).length > 0 && (
        <div className="flex flex-col gap-2">
          <span className="label text-paper/40">UNASSIGNED · {members.filter((m) => !m.team).length}</span>
          <div className="flex flex-wrap gap-2">
            {members.filter((m) => !m.team).map((m) => (
              <span
                key={m.userId}
                className="rounded-pill border border-paper/10 px-3 py-1 text-sm text-paper/60"
              >
                {m.name}
              </span>
            ))}
          </div>
        </div>
      )}

      {/* Save controls */}
      <div className="flex flex-col gap-3">
        <button
          type="button"
          onClick={handleSave}
          disabled={isPending}
          className="rounded-pill bg-gold px-4 py-3 label text-navy self-start disabled:opacity-50"
        >
          {saveStatus === 'saving' ? 'SAVING…' : 'SAVE'}
        </button>

        {saveStatus === 'ok' && (
          <p className="text-sm text-aqua">Teams configuration saved.</p>
        )}
        {saveStatus === 'error' && saveError && (
          <p className="text-sm text-red-400">{saveError}</p>
        )}
      </div>
    </div>
  );
}
