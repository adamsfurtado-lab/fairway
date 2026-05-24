'use client';

import { useEffect, useState } from 'react';

const DISMISSED_KEY = 'fairway_install_dismissed';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function InstallCoachmark() {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [dismissed, setDismissed] = useState(true); // start hidden until we know

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (localStorage.getItem(DISMISSED_KEY)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setPromptEvent(e as BeforeInstallPromptEvent);
      setDismissed(false);
    };

    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  function handleAdd() {
    if (!promptEvent) return;
    promptEvent.prompt();
    promptEvent.userChoice.then(() => {
      setDismissed(true);
    });
  }

  function handleDismiss() {
    localStorage.setItem(DISMISSED_KEY, '1');
    setDismissed(true);
  }

  if (dismissed || !promptEvent) return null;

  return (
    <div className="fixed inset-x-0 bottom-20 z-30 mx-4 flex items-center justify-between gap-3 rounded-card border border-paper/20 bg-navy-2 px-4 py-3 shadow-lg">
      <p className="text-paper/80 text-sm flex-1">
        Add FAIRWAY to your home screen for the best experience.
      </p>
      <div className="flex items-center gap-2 shrink-0">
        <button
          onClick={handleAdd}
          className="label text-xs text-aqua hover:text-gold"
        >
          ADD
        </button>
        <button
          onClick={handleDismiss}
          className="label text-xs text-paper/40 hover:text-paper"
          aria-label="Dismiss install prompt"
        >
          ✕
        </button>
      </div>
    </div>
  );
}
