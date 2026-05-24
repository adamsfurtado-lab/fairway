'use client';

import { useState } from 'react';
import type { LineItemDisplay } from './page';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Props ─────────────────────────────────────────────────────────────────────

type Props = {
  tripId: number;
  tripName: string;
  teamName: string | null;
  totalOwed: number;
  openItems: LineItemDisplay[];
  paidItems: LineItemDisplay[];
  venmoHandle: string | null;
  applecashPhone: string | null;
};

// ── Toast ─────────────────────────────────────────────────────────────────────

type ToastState = { message: string; key: number } | null;

function Toast({ toast }: { toast: ToastState }) {
  if (!toast) return null;
  return (
    <div
      key={toast.key}
      className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-aqua text-navy px-5 py-3 rounded-pill label shadow-lg animate-fade-in"
    >
      {toast.message}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

export function BalancePlayerView({
  tripId: _tripId,
  tripName,
  teamName,
  totalOwed,
  openItems,
  paidItems,
  venmoHandle,
  applecashPhone,
}: Props) {
  const [paidExpanded, setPaidExpanded] = useState(false);
  const [toast, setToast] = useState<ToastState>(null);

  function showToast(message: string) {
    setToast({ message, key: Date.now() });
    setTimeout(() => setToast(null), 4000);
  }

  // Build Venmo deep-link
  const venmoUrl = venmoHandle
    ? `venmo://paycharge?txn=pay&recipients=${encodeURIComponent(venmoHandle)}&amount=${(totalOwed / 100).toFixed(2)}&note=${encodeURIComponent('Fairway Trip')}`
    : null;
  const venmoFallbackUrl = venmoHandle
    ? `https://venmo.com/${encodeURIComponent(venmoHandle)}`
    : null;

  async function handleAppleCash() {
    const amount = (totalOwed / 100).toFixed(2);
    try {
      await navigator.clipboard.writeText(amount);
    } catch {
      // clipboard may not be available
    }
    if (applecashPhone) {
      window.open(`sms:${applecashPhone}`, '_blank');
    }
    showToast('Amount copied. Open Messages to send Apple Cash.');
  }

  const allPaid = totalOwed === 0 && openItems.length === 0;

  return (
    <div className="flex flex-col gap-8 pt-10 pb-20 max-w-xl mx-auto px-4">
      {/* Header */}
      <div>
        <div className="label text-paper/50 mb-1">{tripName}{teamName ? ` · ${teamName}` : ''}</div>
        <h1 className="font-display text-3xl text-paper">Balance</h1>
      </div>

      {/* Hero */}
      <div className="rounded-card bg-navy-2/60 border border-paper/10 p-6 flex flex-col items-center gap-2 text-center">
        {allPaid ? (
          <>
            <div className="text-5xl font-display text-aqua">$0.00</div>
            <div className="label text-aqua mt-1">All paid — thank you</div>
          </>
        ) : (
          <>
            <div className="text-5xl font-display text-gold">${formatCents(totalOwed)}</div>
            <div className="label text-paper/60 mt-1">outstanding</div>
          </>
        )}
      </div>

      {/* Payment buttons — only show if there's something owed */}
      {!allPaid && (venmoHandle || applecashPhone) && (
        <div className="flex flex-col gap-3">
          {venmoHandle && venmoUrl && (
            <a
              href={venmoUrl}
              onError={() => {
                // deep link failed, fallback to web
                if (venmoFallbackUrl) window.open(venmoFallbackUrl, '_blank');
              }}
              className="rounded-pill bg-[#3D95CE] text-white label text-center py-3 px-6 hover:opacity-90 transition-opacity"
            >
              PAY WITH VENMO
            </a>
          )}
          {applecashPhone && (
            <button
              onClick={handleAppleCash}
              className="rounded-pill bg-paper/10 text-paper label py-3 px-6 hover:bg-paper/20 transition-colors"
            >
              APPLE CASH
            </button>
          )}
        </div>
      )}

      {/* Open line items */}
      {openItems.length > 0 && (
        <div className="flex flex-col gap-2">
          <div className="label text-paper/50">OUTSTANDING</div>
          <div className="flex flex-col gap-2">
            {openItems.map((item) => (
              <div
                key={item.id}
                className="rounded-card bg-navy-2/40 border border-paper/10 p-4 flex items-center justify-between gap-4"
              >
                <div className="flex flex-col gap-0.5 min-w-0">
                  <div className="text-paper font-medium truncate">{item.description}</div>
                  <div className="label text-paper/40">{formatDate(item.created_at)}</div>
                </div>
                <div className="text-gold font-display text-lg shrink-0">
                  ${formatCents(item.amount_cents)}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Paid items — collapsible */}
      {paidItems.length > 0 && (
        <div className="flex flex-col gap-2">
          <button
            onClick={() => setPaidExpanded((prev) => !prev)}
            className="flex items-center justify-between w-full"
          >
            <div className="label text-paper/50">PAID ITEMS ({paidItems.length})</div>
            <div className="label text-paper/40">{paidExpanded ? '▲ HIDE' : '▼ SHOW'}</div>
          </button>
          {paidExpanded && (
            <div className="flex flex-col gap-2">
              {paidItems.map((item) => (
                <div
                  key={item.id}
                  className="rounded-card bg-navy-2/20 border border-paper/5 p-4 flex items-center justify-between gap-4 opacity-70"
                >
                  <div className="flex flex-col gap-0.5 min-w-0">
                    <div className="text-paper/80 font-medium truncate">{item.description}</div>
                    <div className="label text-paper/40">
                      {formatDate(item.paid_at ?? item.created_at)} · PAID
                    </div>
                  </div>
                  <div className="text-paper/50 font-display text-lg shrink-0 line-through">
                    ${formatCents(item.amount_cents)}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <Toast toast={toast} />
    </div>
  );
}
