'use client';

import { useEffect, useState } from 'react';

interface WelcomeBannerProps {
  tripName: string;
  userName: string;
  tripId: number;
}

export function WelcomeBanner({ tripName, userName, tripId }: WelcomeBannerProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const key = `fairway_welcomed_${tripId}`;
    if (!localStorage.getItem(key)) {
      setVisible(true);
    }
  }, [tripId]);

  function handleDismiss() {
    localStorage.setItem(`fairway_welcomed_${tripId}`, '1');
    setVisible(false);
  }

  if (!visible) return null;

  return (
    <div className="fixed inset-0 z-50 bg-navy/95 flex flex-col items-center justify-center p-10 gap-8">
      <div className="flex flex-col items-center gap-6 max-w-sm w-full text-center">
        <h1 className="display text-paper text-2xl">
          Welcome to {tripName}, {userName}!
        </h1>
        <p className="label text-paper/60 text-sm">Here&apos;s what you need to know:</p>
        <ul className="flex flex-col gap-3 text-left w-full">
          {[
            ['HOME', 'Live leaderboard and match scores'],
            ['SCHEDULE', 'Session schedule and match details'],
            ['CHAT', 'Team and trip chat'],
            ['MORE', 'Files, balance, announcements'],
          ].map(([tab, desc]) => (
            <li key={tab} className="flex gap-3 items-start">
              <span className="label text-aqua text-xs w-20 shrink-0 pt-0.5">{tab}</span>
              <span className="text-paper/70 text-sm">{desc}</span>
            </li>
          ))}
        </ul>
        <button
          onClick={handleDismiss}
          className="mt-2 rounded-pill bg-gold px-8 py-3 label text-sm text-navy hover:bg-gold/90 transition-colors"
        >
          GOT IT →
        </button>
      </div>
    </div>
  );
}
