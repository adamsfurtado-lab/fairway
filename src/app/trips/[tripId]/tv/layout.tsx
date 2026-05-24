// TV routes are fullscreen — no shell, no navigation, no bottom tab bar.
// Designed to be displayed on a TV or large monitor.
export default function TvLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-navy overflow-hidden">
      {children}
    </div>
  );
}
