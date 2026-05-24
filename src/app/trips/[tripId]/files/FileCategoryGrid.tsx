'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createCategory, deleteCategory } from '@/lib/files/actions';

type CategoryWithCount = {
  id: number;
  name: string;
  sortOrder: number;
  fileCount: number;
};

type Props = {
  tripId: number;
  categories: CategoryWithCount[];
  isAdmin: boolean;
};

export function FileCategoryGrid({ tripId, categories, isAdmin }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [showNewForm, setShowNewForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);

  function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const trimmed = newName.trim();
    if (!trimmed) {
      setError('Category name is required.');
      return;
    }
    startTransition(async () => {
      const result = await createCategory(tripId, trimmed);
      if (result.ok) {
        setNewName('');
        setShowNewForm(false);
        router.refresh();
      } else {
        setError(result.error);
      }
    });
  }

  function handleDelete(id: number) {
    setError(null);
    startTransition(async () => {
      const result = await deleteCategory(id);
      if (result.ok) {
        setConfirmDeleteId(null);
        router.refresh();
      } else {
        setError(result.error);
        setConfirmDeleteId(null);
      }
    });
  }

  const inputClass =
    'w-full rounded-card bg-navy-2/40 border border-paper/20 text-paper px-4 py-3 text-sm placeholder:text-paper/30 focus:outline-none focus:border-aqua/60';

  return (
    <div className="flex flex-col gap-6">
      {/* Category grid */}
      {categories.length === 0 && (
        <p className="text-paper/50 text-sm">
          No file categories yet.{isAdmin ? ' Create one below.' : ''}
        </p>
      )}

      <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 md:grid-cols-3">
        {categories.map((cat) => (
          <div
            key={cat.id}
            className="rounded-card bg-navy-2/40 border border-paper/10 p-5 flex flex-col gap-3"
          >
            <div className="flex items-start justify-between gap-2">
              <button
                onClick={() => router.push(`/trips/${tripId}/files/${cat.id}`)}
                className="text-left flex-1"
              >
                <p className="text-paper font-medium text-base hover:text-gold transition-colors">
                  {cat.name}
                </p>
                <p className="label text-paper/40 text-xs mt-1">
                  {cat.fileCount} {cat.fileCount === 1 ? 'file' : 'files'}
                </p>
              </button>

              {isAdmin && (
                <div className="flex items-center gap-2 shrink-0">
                  {confirmDeleteId === cat.id ? (
                    <>
                      <button
                        onClick={() => handleDelete(cat.id)}
                        disabled={isPending}
                        className="label text-xs text-red-400 hover:text-red-300 transition-colors disabled:opacity-50"
                      >
                        CONFIRM
                      </button>
                      <button
                        onClick={() => setConfirmDeleteId(null)}
                        className="label text-xs text-paper/40 hover:text-paper transition-colors"
                      >
                        CANCEL
                      </button>
                    </>
                  ) : (
                    <button
                      onClick={() => setConfirmDeleteId(cat.id)}
                      className="label text-xs text-paper/30 hover:text-red-400 transition-colors"
                      aria-label={`Delete ${cat.name}`}
                    >
                      DELETE
                    </button>
                  )}
                </div>
              )}
            </div>

            <button
              onClick={() => router.push(`/trips/${tripId}/files/${cat.id}`)}
              className="self-start rounded-pill bg-paper/10 hover:bg-paper/20 transition-colors px-4 py-2 label text-paper/70 text-xs"
            >
              VIEW FILES →
            </button>
          </div>
        ))}
      </div>

      {/* Error message */}
      {error && <p className="text-sm text-red-400">{error}</p>}

      {/* Admin: new category */}
      {isAdmin && (
        <div className="mt-2">
          {showNewForm ? (
            <form onSubmit={handleCreate} className="flex flex-col gap-3 max-w-sm">
              <input
                type="text"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="Category name…"
                autoFocus
                className={inputClass}
              />
              <div className="flex items-center gap-3">
                <button
                  type="submit"
                  disabled={isPending}
                  className="rounded-pill bg-gold px-5 py-2 label text-navy text-sm hover:bg-gold/90 disabled:opacity-50 transition-colors"
                >
                  {isPending ? 'SAVING…' : 'CREATE'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowNewForm(false);
                    setNewName('');
                    setError(null);
                  }}
                  className="label text-paper/50 hover:text-paper text-sm transition-colors"
                >
                  CANCEL
                </button>
              </div>
            </form>
          ) : (
            <button
              onClick={() => setShowNewForm(true)}
              className="rounded-pill border border-dashed border-paper/20 hover:border-gold/50 hover:text-gold text-paper/50 px-5 py-3 label text-sm transition-colors"
            >
              + NEW CATEGORY
            </button>
          )}
        </div>
      )}
    </div>
  );
}
