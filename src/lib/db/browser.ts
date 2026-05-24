'use client';

import { createBrowserClient } from '@supabase/ssr';
import type { Database } from './types.gen';

// Browser-side Supabase client. Uses the anon key and respects RLS as the
// authenticated user. Safe to import anywhere on the client.
export function createClient() {
  return createBrowserClient<Database>(
    requireEnv('NEXT_PUBLIC_SUPABASE_URL'),
    requireEnv('NEXT_PUBLIC_SUPABASE_ANON_KEY'),
  );
}

function requireEnv(key: 'NEXT_PUBLIC_SUPABASE_URL' | 'NEXT_PUBLIC_SUPABASE_ANON_KEY'): string {
  // Dynamic bracket access doesn't work for NEXT_PUBLIC_ vars — Next.js only
  // inlines them when the key is a static string literal.
  const value =
    key === 'NEXT_PUBLIC_SUPABASE_URL'
      ? process.env.NEXT_PUBLIC_SUPABASE_URL
      : process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!value) {
    throw new Error(
      `Missing ${key}. Copy .env.example to .env.local and fill in.`,
    );
  }
  return value;
}
