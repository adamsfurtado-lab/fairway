import { Panel } from '@/components/brand/Panel';

/**
 * Shown when a route needs Supabase but env vars aren't set yet. Keeps the
 * app usable during M0/M1 scaffolding before the hosted project exists.
 */
export function NotConfigured({ what }: { what: string }) {
  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-6 pt-10 max-w-xl">
        <div className="label text-aqua">NOT CONFIGURED</div>
        <h1 className="text-4xl text-paper md:text-5xl">
          {what} needs <span className="it text-gold">Supabase</span>.
        </h1>
        <p className="text-paper/70">
          Fill <code className="font-mono text-gold">.env.local</code> with
          your Supabase URL + anon key. See{' '}
          <code className="font-mono text-gold">supabase/README.md</code> for
          the runbook.
        </p>
      </div>
    </Panel>
  );
}
