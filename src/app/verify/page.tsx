import { redirect } from 'next/navigation';
import { VerifyForm } from './VerifyForm';
import { Panel } from '@/components/brand/Panel';

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ phone?: string; slug?: string }>;
}) {
  const { phone, slug } = await searchParams;
  if (!phone || !slug) redirect('/');

  return (
    <Panel variant="dark" className="min-h-dvh">
      <div className="flex flex-col gap-10 pt-10">
        <div className="label text-aqua">VERIFY</div>
        <h1 className="text-4xl text-paper md:text-6xl">
          Enter the <span className="it text-gold">6-digit code</span>
          <br />
          <span className="text-2xl opacity-70 md:text-3xl">sent to {phone}</span>
        </h1>
        <VerifyForm phone={phone} tripSlug={slug} />
      </div>
    </Panel>
  );
}
