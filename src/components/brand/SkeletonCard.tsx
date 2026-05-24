import { Skeleton } from './Skeleton';

export function SkeletonCard() {
  return (
    <div className="rounded-card border border-paper/10 p-4 flex flex-col gap-3">
      <Skeleton height="1rem" width="100%" />
      <Skeleton height="1rem" width="60%" />
    </div>
  );
}
