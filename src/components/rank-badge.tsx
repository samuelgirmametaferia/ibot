"use client";

import type { UserRank } from '@/types/rank';

type Props = {
  rank: UserRank | null;
  className?: string;
};

export default function RankBadge({ rank, className }: Props) {
  if (!rank) return null;

  const classes = [
    'inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium leading-tight',
    rank.theme,
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')
    .trim();

  return (
    <span className={classes} title={rank.description}>
      {rank.label}
    </span>
  );
}
