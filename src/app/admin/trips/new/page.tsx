import { redirect } from 'next/navigation';
import { createClient, isSupabaseConfigured } from '@/lib/db/server';
import { Panel } from '@/components/brand/Panel';
import { NotConfigured } from '@/components/NotConfigured';
import { NewTripForm } from './NewTripForm';

// Super-admin only. If the caller isn't signed in, send them through the
// auth flow. Authorization is re-checked server-side in the action.
export default async function NewTripPage() {
  if (!isSupabaseConfigured()) return <NotConfigured what="Trip creation" />;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect('/');

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <div className="label text-aqua">ADMIN</div>
        <h1 className="text-4xl text-paper md:text-6xl">
          New <span className="it text-gold">trip</span>.
        </h1>
        <NewTripForm />
      </div>
    </Panel>
  );
}
