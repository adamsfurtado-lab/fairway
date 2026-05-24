'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createTemplate, deleteTemplate } from '@/lib/announcements/actions';
import type { TemplateRow } from './page';

type Props = {
  tripId: number;
  initialTemplates: TemplateRow[];
};

export function AdminTemplatesClient({ tripId, initialTemplates }: Props) {
  const router = useRouter();
  const [templates, setTemplates] = useState<TemplateRow[]>(initialTemplates);
  const [name, setName] = useState('');
  const [body, setBody] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAdd() {
    if (!name.trim()) { setError('Name is required.'); return; }
    if (!body.trim()) { setError('Body is required.'); return; }
    setError(null);
    startTransition(async () => {
      const result = await createTemplate(tripId, { name, body });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setName('');
      setBody('');
      router.refresh();
    });
  }

  function handleDelete(id: number, tplName: string) {
    if (!window.confirm(`Delete template "${tplName}"?`)) return;
    startTransition(async () => {
      const result = await deleteTemplate(id);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setTemplates((prev) => prev.filter((t) => t.id !== id));
    });
  }

  // Sync with server re-renders
  // (initialTemplates changing means the server sent updated data)

  return (
    <div className="flex flex-col gap-8 max-w-2xl">
      {/* Existing templates */}
      {templates.length === 0 ? (
        <p className="text-paper/40 text-sm">No templates yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {templates.map((tpl) => (
            <li
              key={tpl.id}
              className="rounded-card border border-paper/10 bg-navy-2/40 p-4 flex flex-col gap-2"
            >
              <div className="flex items-start justify-between gap-4">
                <span className="label text-gold text-sm">{tpl.name}</span>
                <button
                  onClick={() => handleDelete(tpl.id, tpl.name)}
                  disabled={isPending}
                  className="label text-xs text-paper/40 hover:text-red-400 transition-colors disabled:opacity-50 shrink-0"
                >
                  DELETE
                </button>
              </div>
              <p className="text-paper/60 text-sm whitespace-pre-wrap">{tpl.body}</p>
            </li>
          ))}
        </ul>
      )}

      {/* Add new template */}
      <div className="flex flex-col gap-4 border-t border-paper/10 pt-6">
        <p className="label text-paper/40 text-xs">ADD TEMPLATE</p>

        <input
          type="text"
          placeholder="Template name (e.g. Tee time reminder)"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="w-full rounded-card bg-navy/80 border border-paper/10 text-paper placeholder-paper/30 p-3 text-sm focus:outline-none focus:border-gold/40"
        />

        <textarea
          placeholder="Template body…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          rows={4}
          className="w-full rounded-card bg-navy/80 border border-paper/10 text-paper placeholder-paper/30 p-3 text-sm resize-none focus:outline-none focus:border-gold/40"
        />

        {error && <p className="text-red-400 text-xs">{error}</p>}

        <button
          onClick={handleAdd}
          disabled={isPending}
          className="rounded-pill bg-gold px-6 py-3 label text-navy text-sm max-w-xs disabled:opacity-50 hover:bg-gold/90 transition-colors"
        >
          {isPending ? 'SAVING…' : '+ ADD TEMPLATE'}
        </button>
      </div>
    </div>
  );
}
