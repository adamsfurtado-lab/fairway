import { cn } from '@/lib/utils';

interface SkeletonProps {
  height?: string | number;
  width?: string | number;
  className?: string;
}

export function Skeleton({ height = '1rem', width = '100%', className }: SkeletonProps) {
  return (
    <div
      className={cn('animate-pulse rounded bg-navy-2/60', className)}
      style={{ height, width }}
    />
  );
}
