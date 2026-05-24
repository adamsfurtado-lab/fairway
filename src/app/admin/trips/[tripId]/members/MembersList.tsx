'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  approveMembership,
  updateMembershipRoles,
} from '@/lib/trips/actions';
import type { TripMembershipRow, UserProfileRow } from '@/lib/db/types';

type Member = {
  user_id: string;
  status: TripMembershipRow['status'];
  roles: string[];
  is_captain: boolean;
  team: TripMembershipRow['team'];
  profile: Pick<UserProfileRow, 'name' | 'phone'> | null;
};

export function MembersList({
  tripId,
  initialMembers,
}: {
  tripId: number;
  initialMembers: Member[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function runApprove(userId: string, waive: boolean) {
    setError(null);
    startTransition(async () => {
      const res = await approveMembership(tripId, userId, waive);
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  }

  function runUpdateRoles(userId: string, roles: string[]) {
    setError(null);
    startTransition(async () => {
      const res = await updateMembershipRoles({
        tripId,
        targetUserId: userId,
        roles,
      });
      if (!res.ok) setError(res.error);
      router.refresh();
    });
  }

  const pendingMembers = initialMembers.filter((m) => m.status === 'pending');
  const activeMembers = initialMembers.filter((m) => m.status === 'active');

  return (
    <div className="flex flex-col gap-8 max-w-3xl">
      {error ? (
        <p role="alert" className="text-sm text-gold">
          {error}
        </p>
      ) : null}

      {pendingMembers.length > 0 ? (
        <section className="flex flex-col gap-3">
          <div className="label text-aqua">PENDING · {pendingMembers.length}</div>
          {pendingMembers.map((m) => (
            <div
              key={m.user_id}
              className="rounded-card border border-aqua/30 bg-navy-2/40 p-4"
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
                <div>
                  <div className="font-display text-xl text-paper">
                    {m.profile?.name ?? 'Unknown'}
                  </div>
                  <div className="label text-paper/50 mt-1">
                    {m.profile?.phone ?? ''}
                  </div>
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => runApprove(m.user_id, false)}
                    className="rounded-pill bg-gold px-3 py-2 label text-navy disabled:opacity-50"
                  >
                    APPROVE · PAID
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => runApprove(m.user_id, true)}
                    className="rounded-pill border border-paper/20 px-3 py-2 label text-paper disabled:opacity-50"
                  >
                    APPROVE · WAIVE
                  </button>
                </div>
              </div>
            </div>
          ))}
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <div className="label text-aqua">ACTIVE · {activeMembers.length}</div>
        {activeMembers.length === 0 ? (
          <div className="text-paper/50 text-sm">No active members yet.</div>
        ) : (
          activeMembers.map((m) => (
            <div
              key={m.user_id}
              className="rounded-card border border-paper/10 bg-navy-2/40 p-4"
            >
              <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                <div>
                  <div className="font-display text-xl text-paper">
                    {m.profile?.name ?? 'Unknown'}
                  </div>
                  <div className="label text-paper/50 mt-1">
                    {(m.roles ?? []).join(' · ').toUpperCase() || 'PLAYER'}
                  </div>
                </div>
                <RolesToggles
                  roles={m.roles}
                  disabled={pending}
                  onChange={(next) => runUpdateRoles(m.user_id, next)}
                />
              </div>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

function RolesToggles({
  roles,
  disabled,
  onChange,
}: {
  roles: string[];
  disabled: boolean;
  onChange: (next: string[]) => void;
}) {
  const has = (r: string) => roles.includes(r);

  function toggle(role: string) {
    const next = has(role) ? roles.filter((r) => r !== role) : [...roles, role];
    // Always retain 'player' as baseline.
    if (!next.includes('player')) next.push('player');
    onChange(next);
  }

  return (
    <div className="flex flex-wrap gap-2">
      {(['trip_admin', 'captain'] as const).map((role) => (
        <button
          key={role}
          type="button"
          disabled={disabled}
          onClick={() => toggle(role)}
          className={
            'rounded-pill px-3 py-2 label disabled:opacity-50 ' +
            (has(role)
              ? 'bg-gold text-navy'
              : 'border border-paper/20 text-paper')
          }
        >
          {role.toUpperCase().replace('_', ' ')}
        </button>
      ))}
    </div>
  );
}
