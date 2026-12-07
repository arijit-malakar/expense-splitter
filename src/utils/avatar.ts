export const AVATAR_PALETTE = [
  "bg-violet-500",
  "bg-sky-500",
  "bg-amber-500",
  "bg-teal-500",
  "bg-yellow-500",
  "bg-pink-500",
  "bg-emerald-500",
  "bg-indigo-500",
  "bg-orange-500",
  "bg-rose-500",
] as const;

export const getAvatarColor = (seed: string): string => {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (31 * hash + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
};
