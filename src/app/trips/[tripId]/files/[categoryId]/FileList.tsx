'use client';

import { useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { deleteFile } from '@/lib/files/actions';
import type { FileItem } from './page';

type Props = {
  tripId: number;
  categoryId: number;
  files: FileItem[];
  isAdmin: boolean;
};

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

function FileTypeIcon({ contentType }: { contentType: string }) {
  if (contentType.startsWith('image/')) {
    return <span className="text-aqua text-lg leading-none">IMG</span>;
  }
  if (contentType === 'application/pdf') {
    return <span className="text-gold text-lg leading-none">PDF</span>;
  }
  if (
    contentType.includes('word') ||
    contentType.includes('document') ||
    contentType.includes('text/')
  ) {
    return <span className="text-paper/70 text-lg leading-none">DOC</span>;
  }
  return <span className="text-paper/40 text-lg leading-none">FILE</span>;
}

// ── Component ─────────────────────────────────────────────────────────────────

export function FileList({ tripId, categoryId, files, isAdmin }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleDelete(id: number) {
    setError(null);
    startTransition(async () => {
      const result = await deleteFile(id);
      if (result.ok) {
        setConfirmDeleteId(null);
        router.refresh();
      } else {
        setError(result.error);
        setConfirmDeleteId(null);
      }
    });
  }

  async function handleUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadError(null);
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append('tripId', String(tripId));
      formData.append('categoryId', String(categoryId));
      formData.append('name', file.name);
      formData.append('file', file);

      const res = await fetch('/api/files/upload', {
        method: 'POST',
        body: formData,
      });

      const json = await res.json() as { ok: boolean; error?: string };
      if (json.ok) {
        router.refresh();
      } else {
        setUploadError(json.error ?? 'Upload failed.');
      }
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Upload failed.');
    } finally {
      setUploading(false);
      // Reset input so the same file can be re-selected after an error
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  return (
    <div className="flex flex-col gap-6">
      {/* File list */}
      {files.length === 0 ? (
        <p className="text-paper/50 text-sm">
          No files yet.{isAdmin ? ' Upload one below.' : ''}
        </p>
      ) : (
        <div className="flex flex-col divide-y divide-paper/10">
          {files.map((f) => (
            <div
              key={f.id}
              className="flex items-center gap-4 py-4 group"
            >
              {/* Icon */}
              <div className="shrink-0 w-12 h-12 rounded-card bg-navy-2/60 flex items-center justify-center label">
                <FileTypeIcon contentType={f.contentType} />
              </div>

              {/* Name + meta */}
              <div className="flex-1 min-w-0">
                <a
                  href={f.storageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-paper hover:text-gold transition-colors font-medium text-sm truncate block"
                >
                  {f.name}
                </a>
                <p className="label text-paper/40 text-xs mt-0.5">
                  {formatBytes(f.sizeBytes)} &middot; {f.uploaderName} &middot; {formatDate(f.createdAt)}
                </p>
              </div>

              {/* Open link */}
              <a
                href={f.storageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 label text-xs text-aqua hover:text-gold transition-colors hidden sm:block"
                aria-label={`Open ${f.name}`}
              >
                OPEN ↗
              </a>

              {/* Admin delete */}
              {isAdmin && (
                <div className="shrink-0 flex items-center gap-2">
                  {confirmDeleteId === f.id ? (
                    <>
                      <button
                        onClick={() => handleDelete(f.id)}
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
                      onClick={() => setConfirmDeleteId(f.id)}
                      className="label text-xs text-paper/30 hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                      aria-label={`Delete ${f.name}`}
                    >
                      DELETE
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Errors */}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {uploadError && <p className="text-sm text-red-400">{uploadError}</p>}

      {/* Admin: upload */}
      {isAdmin && (
        <div className="mt-2 flex flex-col gap-2">
          <input
            ref={fileInputRef}
            type="file"
            id="file-upload-input"
            className="sr-only"
            onChange={handleUpload}
            disabled={uploading}
          />
          <label
            htmlFor="file-upload-input"
            className={`inline-flex cursor-pointer rounded-pill border border-dashed border-paper/20 hover:border-gold/50 hover:text-gold text-paper/50 px-5 py-3 label text-sm transition-colors w-fit ${
              uploading ? 'opacity-50 pointer-events-none' : ''
            }`}
          >
            {uploading ? 'UPLOADING…' : '+ UPLOAD FILE'}
          </label>
          <p className="label text-paper/30 text-xs">
            Max 50 MB. PDF, images, Word docs, and other common formats.
          </p>
        </div>
      )}
    </div>
  );
}
