'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';

interface SearchResult {
  name: string;
  city: string;
  state: string;
  rating: number;
  slope: number;
  par: number;
}

interface HoleData {
  par: number;
  strokeIndex: number;
  yardage: string;
}

const DEFAULT_HOLES: HoleData[] = Array.from({ length: 18 }, () => ({
  par: 4,
  strokeIndex: 0,
  yardage: '',
}));

function validateStrokeIndexes(holes: HoleData[]): string | null {
  const indexes = holes.map((h) => h.strokeIndex);
  const set = new Set(indexes);
  if (set.has(0)) return 'All stroke indexes must be filled in.';
  if (set.size !== 18) return 'Stroke indexes must be unique (1–18, each exactly once).';
  for (const idx of indexes) {
    if (idx < 1 || idx > 18) return 'Each stroke index must be between 1 and 18.';
  }
  return null;
}

export function AddCourseForm({ tripId }: { tripId: number }) {
  const router = useRouter();
  const [step, setStep] = useState<'search' | 'holes'>('search');

  const [query, setQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);

  const [courseName, setCourseName] = useState('');
  const [par, setPar] = useState('72');
  const [rating, setRating] = useState('');
  const [slope, setSlope] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');

  const [holes, setHoles] = useState<HoleData[]>(DEFAULT_HOLES);
  const [holeError, setHoleError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const [pending, startTransition] = useTransition();

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (query.trim().length < 3) {
      setSearchError('Enter at least 3 characters.');
      return;
    }
    setSearchError(null);
    setSearchResults(null);
    setIsSearching(true);
    try {
      const res = await fetch(
        `/api/usga/course-search?q=${encodeURIComponent(query.trim())}`,
      );
      const data = (await res.json()) as {
        courses: SearchResult[];
        error?: string;
      };
      if (data.error && data.courses.length === 0) {
        setSearchError(data.error);
      } else {
        setSearchResults(data.courses);
      }
    } catch {
      setSearchError('Search unavailable — enter manually.');
    } finally {
      setIsSearching(false);
    }
  }

  function selectResult(r: SearchResult) {
    setCourseName(r.name);
    setPar(String(r.par || 72));
    setRating(r.rating ? r.rating.toFixed(1) : '');
    setSlope(String(r.slope || ''));
    setCity(r.city);
    setState(r.state);
    setSearchResults(null);
    setStep('holes');
  }

  function enterManually() {
    setSearchResults(null);
    setStep('holes');
  }

  function canProceedToHoles() {
    return (
      courseName.trim() !== '' &&
      par.trim() !== '' &&
      rating.trim() !== '' &&
      slope.trim() !== ''
    );
  }

  function updateHole(
    index: number,
    field: keyof HoleData,
    value: string,
  ) {
    setHoles((prev) => {
      const next = [...prev] as HoleData[];
      const current = next[index] ?? { par: 4, strokeIndex: 0, yardage: '' };
      if (field === 'par') {
        next[index] = { par: parseInt(value, 10) || 4, strokeIndex: current.strokeIndex, yardage: current.yardage };
      } else if (field === 'strokeIndex') {
        next[index] = { par: current.par, strokeIndex: parseInt(value, 10) || 0, yardage: current.yardage };
      } else {
        next[index] = { par: current.par, strokeIndex: current.strokeIndex, yardage: value };
      }
      return next;
    });
    setHoleError(null);
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const siError = validateStrokeIndexes(holes);
    if (siError) {
      setHoleError(siError);
      return;
    }
    setSubmitError(null);
    startTransition(async () => {
      const supabase = createClient();

      const courseInsert = await supabase
        .from('courses')
        .insert({
          trip_id: tripId,
          name: courseName.trim(),
          par: parseInt(par, 10),
          rating: parseFloat(rating),
          slope: parseInt(slope, 10),
          city: city.trim() || null,
          state: state.trim() || null,
        })
        .select('id')
        .single();

      if (courseInsert.error || !courseInsert.data) {
        setSubmitError(courseInsert.error?.message ?? 'Failed to save course.');
        return;
      }

      const courseId = courseInsert.data.id as number;

      const holeRows = holes.map((h, i) => ({
        course_id: courseId,
        hole_number: i + 1,
        par: h.par,
        stroke_index: h.strokeIndex,
        yardage: h.yardage ? parseInt(h.yardage, 10) : null,
      }));

      const holeInsert = await supabase
        .from('course_holes')
        .upsert(holeRows, { onConflict: 'course_id,hole_number' });

      if (holeInsert.error) {
        setSubmitError(holeInsert.error.message);
        return;
      }

      router.push(`/admin/trips/${tripId}/courses`);
    });
  }

  const inputClass =
    'rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper focus:border-gold focus:outline-none';
  const smallInputClass =
    'w-full rounded-pill border border-paper/20 bg-transparent px-3 py-2 text-paper text-sm focus:border-gold focus:outline-none';

  if (step === 'holes') {
    return (
      <form onSubmit={handleSave} className="flex flex-col gap-8 max-w-2xl">
        <div className="rounded-card border border-paper/10 bg-navy-2/40 p-5 flex flex-col gap-4">
          <p className="label text-paper/50">COURSE DETAILS</p>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="cname">
                Name
              </label>
              <input
                id="cname"
                required
                value={courseName}
                onChange={(e) => setCourseName(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="cpar">
                Par
              </label>
              <input
                id="cpar"
                type="number"
                required
                min={60}
                max={80}
                value={par}
                onChange={(e) => setPar(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="crating">
                Course rating
              </label>
              <input
                id="crating"
                type="number"
                step="0.1"
                required
                value={rating}
                onChange={(e) => setRating(e.target.value)}
                placeholder="72.4"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="cslope">
                Slope
              </label>
              <input
                id="cslope"
                type="number"
                required
                value={slope}
                onChange={(e) => setSlope(e.target.value)}
                placeholder="128"
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="ccity">
                City
              </label>
              <input
                id="ccity"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className={inputClass}
              />
            </div>
            <div className="flex flex-col gap-2">
              <label className="label text-paper/60" htmlFor="cstate">
                State
              </label>
              <input
                id="cstate"
                value={state}
                onChange={(e) => setState(e.target.value)}
                placeholder="RI"
                className={inputClass}
              />
            </div>
          </div>
          <button
            type="button"
            onClick={() => setStep('search')}
            className="label text-aqua hover:text-gold self-start text-sm"
          >
            ← Change course
          </button>
        </div>

        <div className="flex flex-col gap-3">
          <p className="label text-paper/50">STROKE INDEX TABLE</p>
          <p className="text-sm text-paper/50">
            Each number 1–18 must appear exactly once in the Stroke Index column.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left">
                  <th className="label text-paper/40 pb-3 pr-4 font-normal w-12">
                    HOLE
                  </th>
                  <th className="label text-paper/40 pb-3 pr-4 font-normal w-28">
                    PAR
                  </th>
                  <th className="label text-paper/40 pb-3 pr-4 font-normal w-28">
                    STROKE IDX
                  </th>
                  <th className="label text-paper/40 pb-3 font-normal w-28">
                    YARDAGE
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-paper/5">
                {holes.map((hole, i) => (
                  <tr key={i}>
                    <td className="py-1.5 pr-4">
                      <span className="text-paper/50">{i + 1}</span>
                    </td>
                    <td className="py-1.5 pr-4">
                      <input
                        type="number"
                        min={3}
                        max={5}
                        required
                        value={hole.par}
                        onChange={(e) => updateHole(i, 'par', e.target.value)}
                        className={smallInputClass}
                      />
                    </td>
                    <td className="py-1.5 pr-4">
                      <input
                        type="number"
                        min={1}
                        max={18}
                        required
                        value={hole.strokeIndex || ''}
                        onChange={(e) =>
                          updateHole(i, 'strokeIndex', e.target.value)
                        }
                        className={smallInputClass}
                      />
                    </td>
                    <td className="py-1.5">
                      <input
                        type="number"
                        min={1}
                        value={hole.yardage}
                        onChange={(e) =>
                          updateHole(i, 'yardage', e.target.value)
                        }
                        placeholder="—"
                        className={smallInputClass}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {holeError ? (
          <p role="alert" className="text-sm text-gold">
            {holeError}
          </p>
        ) : null}
        {submitError ? (
          <p role="alert" className="text-sm text-gold">
            {submitError}
          </p>
        ) : null}

        <button
          type="submit"
          disabled={pending || !canProceedToHoles()}
          className="rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50 max-w-sm"
        >
          {pending ? 'SAVING…' : 'SAVE COURSE'}
        </button>
      </form>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-lg">
      <form onSubmit={handleSearch} className="flex gap-3">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by course name"
          className={`flex-1 ${inputClass}`}
        />
        <button
          type="submit"
          disabled={isSearching || query.trim().length < 3}
          className="rounded-pill bg-navy-2 px-5 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50 shrink-0"
        >
          {isSearching ? 'SEARCHING…' : 'SEARCH'}
        </button>
      </form>

      {searchError ? (
        <p className="text-sm text-gold">{searchError}</p>
      ) : null}

      {searchResults !== null && searchResults.length === 0 ? (
        <p className="text-sm text-paper/60">
          No results found. Enter course details manually below.
        </p>
      ) : null}

      {searchResults !== null && searchResults.length > 0 ? (
        <ul className="flex flex-col gap-2">
          {searchResults.map((r, i) => (
            <li key={i}>
              <button
                type="button"
                onClick={() => selectResult(r)}
                className="w-full text-left rounded-card border border-paper/10 bg-navy-2/40 px-4 py-3 hover:border-gold/40 hover:bg-navy-2/60 transition-colors"
              >
                <div className="font-display text-paper">{r.name}</div>
                <div className="text-sm text-paper/50 mt-0.5">
                  {[r.city, r.state].filter(Boolean).join(', ')}
                  {r.rating ? ` · Rating ${r.rating}` : ''}
                  {r.slope ? ` · Slope ${r.slope}` : ''}
                </div>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-4 pt-2">
        {searchResults !== null || searchError ? (
          <p className="label text-paper/40">OR ENTER MANUALLY</p>
        ) : null}

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-2 sm:col-span-2">
            <label className="label text-paper/60" htmlFor="mname">
              Course name
            </label>
            <input
              id="mname"
              value={courseName}
              onChange={(e) => setCourseName(e.target.value)}
              placeholder="Pasture Valley Golf Club"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="mpar">
              Par
            </label>
            <input
              id="mpar"
              type="number"
              min={60}
              max={80}
              value={par}
              onChange={(e) => setPar(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="mrating">
              Course rating
            </label>
            <input
              id="mrating"
              type="number"
              step="0.1"
              value={rating}
              onChange={(e) => setRating(e.target.value)}
              placeholder="72.4"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="mslope">
              Slope
            </label>
            <input
              id="mslope"
              type="number"
              value={slope}
              onChange={(e) => setSlope(e.target.value)}
              placeholder="128"
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="mcity">
              City
            </label>
            <input
              id="mcity"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label className="label text-paper/60" htmlFor="mstate">
              State
            </label>
            <input
              id="mstate"
              value={state}
              onChange={(e) => setState(e.target.value)}
              placeholder="RI"
              className={inputClass}
            />
          </div>
        </div>

        <button
          type="button"
          disabled={!canProceedToHoles()}
          onClick={enterManually}
          className="rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50 max-w-sm"
        >
          NEXT: ENTER HOLE DATA →
        </button>
      </div>
    </div>
  );
}
