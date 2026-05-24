import { cn } from '@/lib/utils';

type Variant = 'cream' | 'paper' | 'dark';

const variantClass: Record<Variant, string> = {
  cream: 'bg-cream text-ink',
  paper: 'bg-paper text-ink',
  dark: 'bg-navy text-paper',
};

/**
 * Full-width section with a centered 1240px content column, per the brand doc.
 * Use `variant` to pick the surface color.
 */
export function Panel({
  variant = 'cream',
  className,
  children,
}: {
  variant?: Variant;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section className={cn('w-full py-20 md:py-section-y', variantClass[variant], className)}>
      <div className="mx-auto w-full max-w-wrap px-6 md:px-10">{children}</div>
    </section>
  );
}
