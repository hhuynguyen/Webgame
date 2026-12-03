const GRADIENTS = [
  'from-violet-500 to-fuchsia-500',
  'from-cyan-500 to-blue-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
  'from-rose-500 to-pink-500',
  'from-indigo-500 to-violet-500',
] as const;

const SIZES = {
  sm: 'h-8 w-8 text-xs',
  md: 'h-10 w-10 text-sm',
  lg: 'h-12 w-12 text-base',
} as const;

function hash(text: string): number {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (h * 31 + text.charCodeAt(i)) | 0;
  return Math.abs(h);
}

interface AvatarProps {
  name: string;
  size?: keyof typeof SIZES;
}

/** Deterministic gradient squircle with the name's initial: same name, same avatar on every peer. */
export function Avatar({ name, size = 'md' }: AvatarProps) {
  const gradient = GRADIENTS[hash(name) % GRADIENTS.length];
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br font-bold text-white ${gradient} ${SIZES[size]}`}
    >
      {name.slice(0, 1).toUpperCase() || '?'}
    </span>
  );
}
