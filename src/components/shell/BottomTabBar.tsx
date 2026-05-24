'use client';

import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';

function extractTripId(pathname: string): string | null {
  const match = pathname.match(/^\/trips\/(\d+)/);
  return match?.[1] ?? null;
}

export function BottomTabBar() {
  const pathname = usePathname();
  const tripId = extractTripId(pathname);

  const TABS = [
    {
      label: 'HOME',
      href: tripId ? `/trips/${tripId}` : '/',
      active: tripId ? pathname === `/trips/${tripId}` : pathname === '/',
    },
    {
      label: 'SCHEDULE',
      href: tripId ? `/trips/${tripId}/schedule` : '#schedule',
      active: tripId ? pathname.startsWith(`/trips/${tripId}/schedule`) : false,
    },
    {
      label: 'CHAT',
      href: tripId ? `/trips/${tripId}/chat` : '#',
      active: tripId ? pathname.startsWith(`/trips/${tripId}/chat`) : false,
    },
    {
      label: 'MORE',
      href: tripId ? `/trips/${tripId}/more` : '#',
      active: tripId ? pathname.startsWith(`/trips/${tripId}/more`) : false,
    },
  ] as const;

  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-navy"
      aria-label="Primary"
    >
      <ul className="mx-auto flex w-full max-w-wrap items-stretch">
        {TABS.map((tab) => (
          <li key={tab.label} className="flex-1">
            <a
              href={tab.href}
              className={cn(
                'flex h-16 items-center justify-center label',
                tab.active ? 'text-aqua' : 'text-paper/60',
              )}
              aria-current={tab.active ? 'page' : undefined}
            >
              {tab.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
