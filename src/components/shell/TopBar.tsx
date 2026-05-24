import { TripSwitcher } from './TripSwitcher';

export function TopBar() {
  return (
    <header className="sticky top-0 z-20 bg-navy text-paper">
      <div className="mx-auto flex h-14 w-full max-w-wrap items-center justify-between px-6">
        <span className="font-display text-2xl leading-display tracking-display">
          Fairway
        </span>
        <TripSwitcher />
      </div>
    </header>
  );
}
