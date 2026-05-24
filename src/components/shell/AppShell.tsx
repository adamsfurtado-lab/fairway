import { TopBar } from './TopBar';
import { BottomTabBar } from './BottomTabBar';
import { PushRegistrar } from './PushRegistrar';
import { InstallCoachmark } from './InstallCoachmark';

/**
 * Mobile-first PWA shell. Top bar is brand/navy; content is the scrollable
 * surface (cream by default); bottom tab bar is the primary nav. Desktop
 * keeps the same vertical stack — tab bar remains since this is a PWA.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-cream">
      <TopBar />
      <PushRegistrar />
      <main className="flex-1 pb-24">{children}</main>
      <BottomTabBar />
      <InstallCoachmark />
    </div>
  );
}
