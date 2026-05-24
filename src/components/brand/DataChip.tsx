import { cn } from '@/lib/utils';

type Tone = 'gold' | 'aqua';

/**
 * Stat chip: mono UPPERCASE label + large accent value (gold = celebration/score,
 * aqua = informational). Used in row groups of 2–4.
 */
export function DataChip({
  label,
  value,
  tone = 'gold',
  className,
}: {
  label: string;
  value: React.ReactNode;
  tone?: Tone;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col gap-2', className)}>
      <span className="label opacity-70">{label}</span>
      <span
        className={cn(
          'font-display text-3xl md:text-5xl leading-display tracking-display',
          tone === 'gold' ? 'text-gold' : 'text-aqua',
        )}
      >
        {value}
      </span>
    </div>
  );
}
