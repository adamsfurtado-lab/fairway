'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  markPaid,
  markUnpaid,
  deleteLineItem,
  addLineItem,
  sendReminder,
  exportLedgerCSV,
} from '@/lib/balance/actions';
import type { MemberBalance, LineItemData } from './page';

// ── Helpers ───────────────────────────────────────────────────────────────────

function formatCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

function formatDate(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

// ── Toast ─────────────────────────────────────────────────────────────────────

type ToastState = { message: string; key: number; variant: 'ok' | 'error' } | null;

function Toast({ toast }: { toast: ToastState }) {
  if (!toast) return null;
  return (
    <div
      key={toast.key}
      className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3 rounded-pill label shadow-lg
        ${toast.variant === 'error' ? 'bg-red-500 text-white' : 'bg-aqua text-navy'}`}
    >
      {toast.message}
    </div>
  );
}

// ── Status badge ──────────────────────────────────────────────────────────────

function StatusBadge({ status }: { status: MemberBalance['status'] }) {
  const cls =
    status === 'PAID'
      ? 'bg-aqua/20 text-aqua'
      : status === 'PARTIAL'
      ? 'bg-gold/20 text-gold'
      : 'bg-red-500/20 text-red-400';
  return (
    <span className={`label px-2 py-0.5 rounded-pill text-xs ${cls}`}>{status}</span>
  );
}

// ── Add line item modal ───────────────────────────────────────────────────────

type AddLineItemModalProps = {
  tripId: number;
  member: MemberBalance;
  onClose: () => void;
  onSuccess: () => void;
  showToast: (msg: string, variant?: 'ok' | 'error') => void;
};

function AddLineItemModal({ tripId, member, onClose, onSuccess, showToast }: AddLineItemModalProps) {
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<'debit' | 'credit'>('debit');
  const [pending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const parsedAmount = parseFloat(amount);
    if (!description.trim()) {
      showToast('Description is required.', 'error');
      return;
    }
    if (isNaN(parsedAmount) || parsedAmount <= 0) {
      showToast('Enter a valid positive amount.', 'error');
      return;
    }
    const amountCents = Math.round(parsedAmount * 100);
    startTransition(async () => {
      const res = await addLineItem(tripId, member.userId, { description, amountCents, type });
      if (res.ok) {
        showToast('Line item added.');
        onSuccess();
        onClose();
      } else {
        showToast(res.error, 'error');
      }
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="rounded-card bg-navy-2 border border-paper/10 p-6 w-full max-w-md flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div className="font-display text-xl text-paper">Add Line Item</div>
          <button onClick={onClose} className="text-paper/40 hover:text-paper text-xl">×</button>
        </div>
        <div className="label text-paper/50">Player: {member.name}</div>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <label className="label text-paper/60">DESCRIPTION</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Trip deposit"
              className="rounded-card bg-paper/5 border border-paper/10 text-paper px-3 py-2 focus:outline-none focus:border-aqua"
            />
          </div>
          <div className="flex gap-3">
            <div className="flex flex-col gap-1 flex-1">
              <label className="label text-paper/60">AMOUNT ($)</label>
              <input
                type="number"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                min="0.01"
                step="0.01"
                placeholder="0.00"
                className="rounded-card bg-paper/5 border border-paper/10 text-paper px-3 py-2 focus:outline-none focus:border-aqua"
              />
            </div>
            <div className="flex flex-col gap-1">
              <label className="label text-paper/60">TYPE</label>
              <select
                value={type}
                onChange={(e) => setType(e.target.value as 'debit' | 'credit')}
                className="rounded-card bg-paper/5 border border-paper/10 text-paper px-3 py-2 focus:outline-none focus:border-aqua"
              >
                <option value="debit">Debit (owes)</option>
                <option value="credit">Credit (reduction)</option>
              </select>
            </div>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-pill border border-paper/20 text-paper/60 label py-2 hover:bg-paper/5"
            >
              CANCEL
            </button>
            <button
              type="submit"
              disabled={pending}
              className="flex-1 rounded-pill bg-gold text-navy label py-2 hover:opacity-90 disabled:opacity-50"
            >
              {pending ? 'SAVING...' : 'ADD ITEM'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Send reminder modal ───────────────────────────────────────────────────────

type ReminderModalProps = {
  tripId: number;
  members: MemberBalance[];
  onClose: () => void;
  showToast: (msg: string, variant?: 'ok' | 'error') => void;
};

function ReminderModal({ tripId, members, onClose, showToast }: ReminderModalProps) {
  const owingMembers = members.filter((m) => m.totalOwed > 0);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(
    new Set(owingMembers.map((m) => m.userId))
  );
  const [message, setMessage] = useState(
    `Hi! This is a friendly reminder that your Fairway trip balance is outstanding. Please send payment at your earliest convenience. Thank you!`
  );
  const [pending, startTransition] = useTransition();

  function toggleUser(userId: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(userId)) next.delete(userId);
      else next.add(userId);
      return next;
    });
  }

  function handleSend() {
    if (selectedIds.size === 0) {
      showToast('Select at least one recipient.', 'error');
      return;
    }
    if (!message.trim()) {
      showToast('Message cannot be empty.', 'error');
      return;
    }
    startTransition(async () => {
      const res = await sendReminder(tripId, [...selectedIds], message);
      if (res.ok) {
        showToast(`Reminder sent to ${selectedIds.size} player${selectedIds.size !== 1 ? 's' : ''}.`);
        onClose();
      } else {
        showToast(res.error, 'error');
      }
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 px-4">
      <div className="rounded-card bg-navy-2 border border-paper/10 p-6 w-full max-w-lg flex flex-col gap-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="font-display text-xl text-paper">Send Reminder</div>
          <button onClick={onClose} className="text-paper/40 hover:text-paper text-xl">×</button>
        </div>

        <div className="flex flex-col gap-2">
          <div className="label text-paper/60">RECIPIENTS</div>
          <div className="flex flex-col gap-1 max-h-40 overflow-y-auto">
            {members.map((m) => (
              <label key={m.userId} className="flex items-center gap-2 cursor-pointer py-1">
                <input
                  type="checkbox"
                  checked={selectedIds.has(m.userId)}
                  onChange={() => toggleUser(m.userId)}
                  className="accent-aqua"
                />
                <span className="text-paper/80">{m.name}</span>
                {m.totalOwed > 0 && (
                  <span className="label text-gold">${formatCents(m.totalOwed)}</span>
                )}
              </label>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-1">
          <label className="label text-paper/60">MESSAGE</label>
          <textarea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={4}
            className="rounded-card bg-paper/5 border border-paper/10 text-paper px-3 py-2 focus:outline-none focus:border-aqua resize-none"
          />
        </div>

        <div className="flex gap-3">
          <button
            onClick={onClose}
            className="flex-1 rounded-pill border border-paper/20 text-paper/60 label py-2 hover:bg-paper/5"
          >
            CANCEL
          </button>
          <button
            onClick={handleSend}
            disabled={pending}
            className="flex-1 rounded-pill bg-gold text-navy label py-2 hover:opacity-90 disabled:opacity-50"
          >
            {pending ? 'SENDING...' : `SEND TO ${selectedIds.size}`}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Player row ────────────────────────────────────────────────────────────────

type PlayerRowProps = {
  tripId: number;
  member: MemberBalance;
  onAction: () => void;
  showToast: (msg: string, variant?: 'ok' | 'error') => void;
  onAddItem: (member: MemberBalance) => void;
};

function PlayerRow({ tripId: _tripId, member, onAction, showToast, onAddItem }: PlayerRowProps) {
  const [expanded, setExpanded] = useState(false);
  const [, startTransition] = useTransition();

  function handleMarkPaid(itemId: number) {
    startTransition(async () => {
      const res = await markPaid(itemId);
      if (res.ok) {
        showToast('Marked as paid.');
        onAction();
      } else {
        showToast(res.error, 'error');
      }
    });
  }

  function handleMarkUnpaid(itemId: number) {
    startTransition(async () => {
      const res = await markUnpaid(itemId);
      if (res.ok) {
        showToast('Marked as unpaid.');
        onAction();
      } else {
        showToast(res.error, 'error');
      }
    });
  }

  function handleDelete(itemId: number) {
    if (!confirm('Delete this line item?')) return;
    startTransition(async () => {
      const res = await deleteLineItem(itemId);
      if (res.ok) {
        showToast('Line item deleted.');
        onAction();
      } else {
        showToast(res.error, 'error');
      }
    });
  }

  return (
    <div className="rounded-card border border-paper/10 bg-navy-2/40 overflow-hidden">
      {/* Summary row */}
      <button
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center justify-between px-4 py-3 gap-4 hover:bg-paper/5 transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0">
          <div className="text-paper font-medium truncate">{member.name}</div>
          <StatusBadge status={member.status} />
        </div>
        <div className="flex items-center gap-4 shrink-0">
          {member.totalOwed > 0 && (
            <div className="text-gold font-display">${formatCents(member.totalOwed)}</div>
          )}
          {member.totalPaid > 0 && (
            <div className="label text-paper/40">${formatCents(member.totalPaid)} paid</div>
          )}
          <div className="text-paper/30 text-sm">{expanded ? '▲' : '▼'}</div>
        </div>
      </button>

      {/* Expanded detail */}
      {expanded && (
        <div className="border-t border-paper/10 px-4 py-3 flex flex-col gap-3">
          {member.items.length === 0 ? (
            <div className="label text-paper/40">No line items yet.</div>
          ) : (
            <div className="flex flex-col gap-2">
              {member.items.map((item) => (
                <LineItemRow
                  key={item.id}
                  item={item}
                  onMarkPaid={handleMarkPaid}
                  onMarkUnpaid={handleMarkUnpaid}
                  onDelete={handleDelete}
                />
              ))}
            </div>
          )}
          <button
            onClick={() => onAddItem(member)}
            className="rounded-pill border border-aqua/40 text-aqua label py-2 px-4 hover:bg-aqua/10 transition-colors text-sm self-start"
          >
            + ADD LINE ITEM
          </button>
        </div>
      )}
    </div>
  );
}

// ── Line item row ─────────────────────────────────────────────────────────────

type LineItemRowProps = {
  item: LineItemData;
  onMarkPaid: (id: number) => void;
  onMarkUnpaid: (id: number) => void;
  onDelete: (id: number) => void;
};

function LineItemRow({ item, onMarkPaid, onMarkUnpaid, onDelete }: LineItemRowProps) {
  const isPaid = item.status === 'paid';
  const isCredit = item.type === 'credit';

  return (
    <div className="flex items-center justify-between gap-3 py-1 border-b border-paper/5 last:border-0">
      <div className="flex flex-col gap-0.5 min-w-0 flex-1">
        <div className={`truncate ${isPaid ? 'text-paper/50 line-through' : 'text-paper/90'}`}>
          {item.description}
        </div>
        <div className="label text-paper/30">{formatDate(item.created_at)}</div>
      </div>
      <div className={`font-display shrink-0 ${isCredit ? 'text-aqua' : isPaid ? 'text-paper/40' : 'text-gold'}`}>
        {isCredit ? '-' : ''}${formatCents(item.amount_cents)}
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {!isCredit && (
          isPaid ? (
            <button
              onClick={() => onMarkUnpaid(item.id)}
              className="label text-xs text-paper/40 hover:text-paper border border-paper/10 rounded-pill px-2 py-0.5"
            >
              UNPAID
            </button>
          ) : (
            <button
              onClick={() => onMarkPaid(item.id)}
              className="label text-xs text-aqua hover:text-aqua/80 border border-aqua/30 rounded-pill px-2 py-0.5"
            >
              MARK PAID
            </button>
          )
        )}
        <button
          onClick={() => onDelete(item.id)}
          className="label text-xs text-red-400/60 hover:text-red-400 border border-red-400/20 rounded-pill px-2 py-0.5"
        >
          DEL
        </button>
      </div>
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────────────

type Props = {
  tripId: number;
  tripName: string;
  members: MemberBalance[];
  totalOwed: number;
  totalCollected: number;
};

export function BalanceAdminView({
  tripId,
  tripName,
  members,
  totalOwed,
  totalCollected,
}: Props) {
  const router = useRouter();
  const [toast, setToast] = useState<ToastState>(null);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [addItemTarget, setAddItemTarget] = useState<MemberBalance | null>(null);
  const [exportPending, startExportTransition] = useTransition();

  function showToast(message: string, variant: 'ok' | 'error' = 'ok') {
    setToast({ message, key: Date.now(), variant });
    setTimeout(() => setToast(null), 4000);
  }

  function handleAction() {
    router.refresh();
  }

  const totalAll = totalOwed + totalCollected;
  const pctCollected = totalAll > 0 ? Math.round((totalCollected / totalAll) * 100) : 0;

  function handleExportCSV() {
    startExportTransition(async () => {
      const res = await exportLedgerCSV(tripId);
      if (!res.ok) {
        showToast(res.error, 'error');
        return;
      }
      const blob = new Blob([res.csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `fairway-balance-trip-${tripId}.csv`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('CSV downloaded.');
    });
  }

  return (
    <div className="flex flex-col gap-8 pt-10 pb-20 max-w-2xl mx-auto px-4">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="label text-paper/50 mb-1">ADMIN · {tripName}</div>
          <h1 className="font-display text-3xl text-paper">Balance</h1>
        </div>
        <a href="/admin" className="label text-paper/40 hover:text-paper text-sm">← BACK</a>
      </div>

      {/* Stats bar */}
      <div className="grid grid-cols-3 gap-3">
        <div className="rounded-card bg-navy-2/60 border border-paper/10 p-4 flex flex-col gap-1">
          <div className="label text-paper/50 text-xs">OUTSTANDING</div>
          <div className="font-display text-2xl text-gold">${formatCents(totalOwed)}</div>
        </div>
        <div className="rounded-card bg-navy-2/60 border border-paper/10 p-4 flex flex-col gap-1">
          <div className="label text-paper/50 text-xs">COLLECTED</div>
          <div className="font-display text-2xl text-aqua">${formatCents(totalCollected)}</div>
        </div>
        <div className="rounded-card bg-navy-2/60 border border-paper/10 p-4 flex flex-col gap-1">
          <div className="label text-paper/50 text-xs">% COLLECTED</div>
          <div className="font-display text-2xl text-paper">{pctCollected}%</div>
        </div>
      </div>

      {/* Action bar */}
      <div className="flex flex-wrap gap-3">
        <button
          onClick={() => setShowReminderModal(true)}
          className="rounded-pill bg-gold text-navy label px-5 py-2 hover:opacity-90"
        >
          SEND REMINDER
        </button>
        <button
          onClick={handleExportCSV}
          disabled={exportPending}
          className="rounded-pill bg-paper/10 text-paper label px-5 py-2 hover:bg-paper/20 disabled:opacity-50"
        >
          {exportPending ? 'EXPORTING...' : 'EXPORT CSV'}
        </button>
      </div>

      {/* Player list */}
      <div className="flex flex-col gap-3">
        {members.length === 0 ? (
          <div className="label text-paper/40">No active members found.</div>
        ) : (
          members
            .sort((a, b) => b.totalOwed - a.totalOwed || a.name.localeCompare(b.name))
            .map((member) => (
              <PlayerRow
                key={member.userId}
                tripId={tripId}
                member={member}
                onAction={handleAction}
                showToast={showToast}
                onAddItem={(m) => setAddItemTarget(m)}
              />
            ))
        )}
      </div>

      {/* Modals */}
      {addItemTarget && (
        <AddLineItemModal
          tripId={tripId}
          member={addItemTarget}
          onClose={() => setAddItemTarget(null)}
          onSuccess={handleAction}
          showToast={showToast}
        />
      )}
      {showReminderModal && (
        <ReminderModal
          tripId={tripId}
          members={members}
          onClose={() => setShowReminderModal(false)}
          showToast={showToast}
        />
      )}

      <Toast toast={toast} />
    </div>
  );
}
