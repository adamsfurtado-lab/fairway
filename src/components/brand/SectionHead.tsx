import { cn } from '@/lib/utils';

/**
 * Two-column section head: mono eyebrow on the left, Instrument Serif h2 +
 * Inter lead on the right. Per the brand doc (§6): grid 1fr 2fr, align-end,
 * ≥28px gap between h2 and lead.
 */
export function SectionHead({
  eyebrow,
  title,
  lead,
  className,
}: {
  eyebrow: string;
  title: React.ReactNode;
  lead?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'grid grid-cols-1 items-end gap-10 md:grid-cols-[1fr_2fr]',
        className,
      )}
    >
      <div className="label text-ink/60">{eyebrow}</div>
      <div className="flex flex-col gap-7">
        <h2 className="text-4xl md:text-6xl">{title}</h2>
        {lead ? <p className="max-w-prose text-base opacity-80">{lead}</p> : null}
      </div>
    </div>
  );
}
