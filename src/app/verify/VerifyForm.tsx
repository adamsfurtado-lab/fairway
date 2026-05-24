'use client';

import { useEffect, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';

const RESEND_COOLDOWN_SECONDS = 30;

export function VerifyForm({
  phone,
  tripSlug,
}: {
  phone: string;
  tripSlug: string;
}) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SECONDS);

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const { error: verifyError } = await supabase.auth.verifyOtp({
        phone,
        token: code,
        type: 'sms',
      });
      if (verifyError) {
        setError(verifyError.message);
        return;
      }
      router.push(`/profile/new?slug=${tripSlug}`);
    });
  }

  async function resend() {
    setError(null);
    setCooldown(RESEND_COOLDOWN_SECONDS);
    const supabase = createClient();
    const { error: resendError } = await supabase.auth.signInWithOtp({ phone });
    if (resendError) setError(resendError.message);
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="label text-paper/60" htmlFor="code">
        6-digit code
      </label>
      <input
        id="code"
        name="code"
        type="text"
        inputMode="numeric"
        pattern="[0-9]{6}"
        autoComplete="one-time-code"
        maxLength={6}
        required
        value={code}
        onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
        className="w-full max-w-sm rounded-pill border border-paper/20 bg-transparent px-4 py-3 font-mono text-2xl tracking-[0.4em] text-paper focus:border-gold focus:outline-none"
      />
      {error ? (
        <p role="alert" className="text-sm text-gold">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending || code.length !== 6}
        className="w-full max-w-sm rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50"
      >
        {pending ? 'VERIFYING…' : 'VERIFY'}
      </button>
      <button
        type="button"
        onClick={resend}
        disabled={cooldown > 0}
        className="max-w-sm text-left text-xs text-paper/60 underline underline-offset-4 disabled:no-underline disabled:opacity-50"
      >
        {cooldown > 0 ? `Didn't get it? Resend in ${cooldown}s` : "Didn't get it? Resend"}
      </button>
    </form>
  );
}
