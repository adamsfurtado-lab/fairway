'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/db/browser';

export function JoinForm({ tripSlug }: { tripSlug: string }) {
  const router = useRouter();
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    startTransition(async () => {
      const supabase = createClient();
      const { error: otpError } = await supabase.auth.signInWithOtp({
        phone: normalizePhone(phone),
      });
      if (otpError) {
        setError(otpError.message);
        return;
      }
      const params = new URLSearchParams({
        phone: normalizePhone(phone),
        slug: tripSlug,
      });
      router.push(`/verify?${params.toString()}`);
    });
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <label className="label text-paper/60" htmlFor="phone">
        Phone number
      </label>
      <input
        id="phone"
        name="phone"
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        required
        value={phone}
        onChange={(e) => setPhone(e.target.value)}
        placeholder="(555) 000-0000"
        className="w-full max-w-sm rounded-pill border border-paper/20 bg-transparent px-4 py-3 text-paper placeholder:text-paper/30 focus:border-gold focus:outline-none"
      />
      {error ? (
        <p role="alert" className="text-sm text-gold">
          {error}
        </p>
      ) : null}
      <button
        type="submit"
        disabled={pending}
        className="w-full max-w-sm rounded-pill bg-navy-2 px-4 py-3 label text-gold ring-1 ring-gold/40 hover:bg-gold hover:text-navy disabled:opacity-50"
      >
        {pending ? 'SENDING…' : 'SEND CODE'}
      </button>
    </form>
  );
}

// Best-effort normalization. Live Twilio integration will reject malformed
// numbers; this just standardizes obvious US formats.
function normalizePhone(input: string): string {
  const digits = input.replace(/\D/g, '');
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith('1')) return `+${digits}`;
  return input.startsWith('+') ? input : `+${digits}`;
}
