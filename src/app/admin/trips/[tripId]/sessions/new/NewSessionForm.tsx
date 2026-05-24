'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createSession, addFormatGroup } from '@/lib/sessions/actions';

// ── Types ────────────────────────────────────────────────────────────────────

type Format = 'best_ball' | 'singles' | 'foursomes' | 'scramble_2' | 'scramble_4';

const FORMAT_LABELS: Record<Format, string> = {
  singles: 'Singles',
  best_ball: 'Best Ball',
  foursomes: 'Foursomes',
  scramble_2: 'Scramble (2-person)',
  scramble_4: 'Scramble (4-person)',
};

const PLAYERS_PER_SIDE: Record<Format, number> = {
  singles: 1,
  best_ball: 2,
  foursomes: 2,
  scramble_2: 2,
  scramble_4: 4,
};

function calcPointValue(format: Format, holes: 9 | 18): number {
  return PLAYERS_PER_SIDE[format] * (holes / 9);
}

type FormatGroupEntry = {
  format: Format;
  holes: 9 | 18;
};

type CourseOption = { id: number; name: string };

interface Props {
  tripId: number;
  teamSize: number | null;
  courses: CourseOption[];
  nextSortOrder: number;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function NewSessionForm({ tripId, teamSize, courses, nextSortOrder }: Props) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  // Step 1 state.
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState('');
  const [sessionDate, setSessionDate] = useState('');
  const [courseId, setCourseId] = useState<number | ''>(courses[0]?.id ?? '');
  const [startType, setStartType] = useState<'sequential' | 'shotgun'>('sequential');
  const [holesPlayed, setHolesPlayed] = useState<'all_18' | 'front_9' | 'back_9'>('all_18');
  const [startTime, setStartTime] = useState('');
  const [step1Error, setStep1Error] = useState<string | null>(null);

  // Step 2 state.
  const [formatGroups, setFormatGroups] = useState<FormatGroupEntry[]>([]);
  const [pendingFormat, setPendingFormat] = useState<Format>('singles');
  const [pendingHoles, setPendingHoles] = useState<9 | 18>(9);
  const [addError, setAddError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // ── Step 1 validation ──────────────────────────────────────────────────────

  function handleNextStep() {
    if (!name.trim()) {
      setStep1Error('Session name is required.');
      return;
    }
    if (!sessionDate) {
      setStep1Error('Session date is required.');
      return;
    }
    if (courseId === '') {
      setStep1Error('Please select a course.');
      return;
    }
    if (startType === 'sequential' && !startTime) {
      setStep1Error('Start time is required for sequential start.');
      return;
    }
    setStep1Error(null);
    setStep(2);
  }

  // ── Format group logic ─────────────────────────────────────────────────────

  function getFormatWarning(format: Format, holes: 9 | 18): string | null {
    if (teamSize === null) return 'Team size is not set on this trip. Set it in Team Setup.';
    const pps = PLAYERS_PER_SIDE[format];
    if (teamSize % pps !== 0) {
      return `Team size (${teamSize}) is not divisible by ${pps} (players per side for ${FORMAT_LABELS[format]}). Choose a different format or update team size.`;
    }
    return null;
  }

  function handleAddFormatGroup() {
    const warning = getFormatWarning(pendingFormat, pendingHoles);
    if (warning) {
      setAddError(warning);
      return;
    }
    setAddError(null);
    setFormatGroups((prev) => [...prev, { format: pendingFormat, holes: pendingHoles }]);
  }

  function removeFormatGroup(index: number) {
    setFormatGroups((prev) => prev.filter((_, i) => i !== index));
  }

  // ── Submission ─────────────────────────────────────────────────────────────

  function handleCreate() {
    if (formatGroups.length === 0) {
      setSubmitError('Add at least one format group.');
      return;
    }
    if (courseId === '') {
      setSubmitError('No course selected.');
      return;
    }
    setSubmitError(null);

    startTransition(async () => {
      const sessionResult = await createSession(tripId, {
        name: name.trim(),
        sessionDate,
        courseId: courseId as number,
        startType,
        holesPlayed,
        startTime: startType === 'sequential' && startTime ? startTime : null,
        sortOrder: nextSortOrder,
      });

      if (!sessionResult.ok) {
        setSubmitError(sessionResult.error);
        return;
      }

      const { sessionId } = sessionResult;

      for (let i = 0; i < formatGroups.length; i++) {
        const fg = formatGroups[i]!;
        const fgResult = await addFormatGroup(sessionId, {
          format: fg.format,
          holes: fg.holes,
          sortOrder: i + 1,
        });
        if (!fgResult.ok) {
          setSubmitError(`Format group ${i + 1}: ${fgResult.error}`);
          return;
        }
      }

      router.push(`/admin/trips/${tripId}/sessions/${sessionId}`);
    });
  }

  // ── Styles ──────────────────────────────────────────────────────────────────

  const inputClass =
    'rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none w-full';
  const selectClass =
    'appearance-none rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none w-full';
  const btnSecondary =
    'rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50';
  const btnPrimary =
    'rounded-pill bg-gold px-4 py-3 label text-navy disabled:opacity-50';

  // ── Step 1 ──────────────────────────────────────────────────────────────────

  if (step === 1) {
    return (
      <div className="flex flex-col gap-6 max-w-lg">
        <p className="label text-paper/40">STEP 1 OF 2 — SESSION DETAILS</p>

        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="sname">
              Session name
            </label>
            <input
              id="sname"
              placeholder="Friday Morning"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="sdate">
              Date
            </label>
            <input
              id="sdate"
              type="date"
              value={sessionDate}
              onChange={(e) => setSessionDate(e.target.value)}
              className={inputClass}
            />
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="scourse">
              Course
            </label>
            {courses.length === 0 ? (
              <p className="text-sm text-gold">
                No courses found. Add a course first.
              </p>
            ) : (
              <select
                id="scourse"
                value={courseId}
                onChange={(e) => setCourseId(Number(e.target.value))}
                className={selectClass}
              >
                {courses.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="flex flex-col gap-2">
            <p className="label text-paper/60">Start type</p>
            <div className="flex flex-col gap-2">
              {(['sequential', 'shotgun'] as const).map((type) => (
                <label key={type} className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="radio"
                    name="startType"
                    value={type}
                    checked={startType === type}
                    onChange={() => setStartType(type)}
                    className="accent-gold"
                  />
                  <span className="text-paper capitalize">{type}</span>
                </label>
              ))}
            </div>
          </div>

          {startType === 'sequential' && (
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="stime">
                Start time
              </label>
              <input
                id="stime"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                className={inputClass}
              />
            </div>
          )}

          <div className="flex flex-col gap-2">
            <p className="label text-paper/60">Holes played</p>
            <div className="flex flex-col gap-2">
              {(
                [
                  { value: 'all_18', label: 'All 18' },
                  { value: 'front_9', label: 'Front 9' },
                  { value: 'back_9', label: 'Back 9' },
                ] as const
              ).map(({ value, label }) => (
                <label key={value} className="flex items-center gap-3 cursor-pointer">
                  <input
                    type="radio"
                    name="holesPlayed"
                    value={value}
                    checked={holesPlayed === value}
                    onChange={() => setHolesPlayed(value)}
                    className="accent-gold"
                  />
                  <span className="text-paper">{label}</span>
                </label>
              ))}
            </div>
          </div>
        </div>

        {step1Error && (
          <p role="alert" className="text-sm text-gold">
            {step1Error}
          </p>
        )}

        <button
          type="button"
          onClick={handleNextStep}
          className={`${btnSecondary} max-w-xs`}
        >
          NEXT: FORMAT GROUPS →
        </button>
      </div>
    );
  }

  // ── Step 2 ──────────────────────────────────────────────────────────────────

  const pendingWarning = getFormatWarning(pendingFormat, pendingHoles);

  return (
    <div className="flex flex-col gap-6 max-w-lg">
      <p className="label text-paper/40">STEP 2 OF 2 — FORMAT GROUPS</p>

      {teamSize === null && (
        <div className="rounded-card border border-gold/30 bg-gold/5 px-4 py-3 text-sm text-gold">
          Trip team size is not set. Set it in Team Setup so match counts can be validated.
        </div>
      )}

      {/* Summary of step 1 */}
      <div className="rounded-card border border-paper/10 bg-navy-2/40 p-4 flex flex-col gap-1">
        <p className="label text-paper/40 text-xs mb-1">SESSION DETAILS</p>
        <p className="text-paper font-display text-lg">{name}</p>
        <p className="text-paper/50 text-sm">
          {sessionDate} &middot;{' '}
          {courses.find((c) => c.id === courseId)?.name ?? 'No course'} &middot;{' '}
          {startType === 'sequential' ? `Sequential ${startTime}` : 'Shotgun'}
        </p>
        <button
          type="button"
          onClick={() => setStep(1)}
          className="label text-aqua hover:text-gold self-start text-xs mt-1"
        >
          ← Edit details
        </button>
      </div>

      {/* Format group adder */}
      <div className="flex flex-col gap-4 rounded-card border border-paper/10 bg-navy-2/40 p-4">
        <p className="label text-paper/40 text-xs">ADD FORMAT GROUP</p>
        <div className="flex flex-col gap-3">
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60 text-sm" htmlFor="fg-format">
              Format
            </label>
            <select
              id="fg-format"
              value={pendingFormat}
              onChange={(e) => {
                setPendingFormat(e.target.value as Format);
                setAddError(null);
              }}
              className={selectClass}
            >
              {(Object.keys(FORMAT_LABELS) as Format[]).map((f) => (
                <option key={f} value={f}>
                  {FORMAT_LABELS[f]}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label text-paper/60 text-sm" htmlFor="fg-holes">
              Holes
            </label>
            <select
              id="fg-holes"
              value={pendingHoles}
              onChange={(e) => {
                setPendingHoles(Number(e.target.value) as 9 | 18);
                setAddError(null);
              }}
              className={selectClass}
            >
              <option value={9}>9 holes</option>
              <option value={18}>18 holes</option>
            </select>
          </div>

          {/* Preview */}
          {teamSize !== null && !pendingWarning && (
            <p className="text-xs text-paper/50">
              {teamSize / PLAYERS_PER_SIDE[pendingFormat]} matches &middot;{' '}
              {calcPointValue(pendingFormat, pendingHoles)} pt
              {calcPointValue(pendingFormat, pendingHoles) !== 1 ? 's' : ''} each
            </p>
          )}

          {pendingWarning && (
            <p className="text-xs text-gold">{pendingWarning}</p>
          )}

          {addError && !pendingWarning && (
            <p role="alert" className="text-xs text-gold">{addError}</p>
          )}
        </div>

        <button
          type="button"
          onClick={handleAddFormatGroup}
          disabled={!!pendingWarning}
          className={`${btnSecondary} max-w-xs`}
        >
          + ADD FORMAT GROUP
        </button>
      </div>

      {/* Added format groups list */}
      {formatGroups.length > 0 && (
        <ul className="flex flex-col gap-2">
          {formatGroups.map((fg, i) => {
            const numMatches = teamSize !== null ? teamSize / PLAYERS_PER_SIDE[fg.format] : null;
            const pv = calcPointValue(fg.format, fg.holes);
            return (
              <li
                key={i}
                className="flex items-center justify-between rounded-card border border-paper/10 bg-navy-2/40 px-4 py-3"
              >
                <div className="flex flex-col gap-0.5">
                  <span className="rounded-pill bg-aqua/10 text-aqua px-3 py-1 text-xs label self-start">
                    {FORMAT_LABELS[fg.format]} · {fg.holes}h
                  </span>
                  {numMatches !== null && (
                    <span className="text-xs text-paper/50 mt-1">
                      {numMatches} match{numMatches !== 1 ? 'es' : ''} &middot; {pv} pt{pv !== 1 ? 's' : ''} each
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => removeFormatGroup(i)}
                  className="label text-paper/40 hover:text-gold text-xs"
                >
                  REMOVE
                </button>
              </li>
            );
          })}
        </ul>
      )}

      {submitError && (
        <p role="alert" className="text-sm text-gold">
          {submitError}
        </p>
      )}

      <button
        type="button"
        onClick={handleCreate}
        disabled={pending || formatGroups.length === 0}
        className={`${btnPrimary} max-w-xs`}
      >
        {pending ? 'CREATING…' : 'CREATE SESSION'}
      </button>
    </div>
  );
}
