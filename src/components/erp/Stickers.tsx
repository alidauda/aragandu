/**
 * The farm's sticker icons, as in the staff app: each thing drawn in colour
 * with a white edge and a little lift, tilted as if pressed on by hand.
 * Drawn on a 64-unit square.
 */
export type StickerName =
  | "egg"
  | "chick"
  | "brooding"
  | "fish"
  | "cow"
  | "feed"
  | "crate"
  | "tag"
  | "receipt"
  | "pond"
  | "dashboard"
  | "inventory"
  | "customers"
  | "payments"
  | "finance"
  | "reports"
  | "team"
  | "activity"
  | "email"
  | "settings"
  | "truck";

const TEAL = "#055A5B";
const SUN = "#FEEA0D";
const INK = "#111814";
const SHADOW = "rgba(17,24,20,0.14)";

/** A shape with its white edge and a soft shadow under it. */
function Cut({ d, fill, edge = 6 }: { d: string; fill: string; edge?: number }) {
  return (
    <>
      <path d={d} fill={SHADOW} stroke={SHADOW} strokeWidth={edge} strokeLinejoin="round" transform="translate(0 2.5)" />
      <path d={d} fill="#fff" stroke="#fff" strokeWidth={edge} strokeLinejoin="round" />
      <path d={d} fill={fill} />
    </>
  );
}

const rect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y}h${w - 2 * r}a${r} ${r} 0 01${r} ${r}v${h - 2 * r}a${r} ${r} 0 01-${r} ${r}h-${w - 2 * r}a${r} ${r} 0 01-${r}-${r}v-${h - 2 * r}a${r} ${r} 0 01${r}-${r}z`;

const DRAW: Record<StickerName, React.ReactNode> = {
  egg: (
    <g transform="rotate(-8 32 34)">
      <Cut d="M32 8c10 0 18 15 18 28a18 18 0 01-36 0C14 23 22 8 32 8z" fill="#F4D7A8" />
      <path d="M24 22c2-4 5-7 8-8" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      <path d="M18 40c4 2 9 3 14 3s10-1 14-3" fill="none" stroke="#E2BA7C" strokeWidth={2} strokeLinecap="round" />
    </g>
  ),
  chick: (
    <g transform="rotate(6 32 34)">
      <Cut d="M33 12a11 11 0 0110.6 13.9C49 28.5 52 34 52 39c0 9-8.5 14-20 14s-20-5-20-14c0-6 4-11 10.5-13.5A11 11 0 0133 12z" fill={SUN} />
      <path d="M43 21l7 2.5-7 2.5z" fill="#E8862A" />
      <circle cx={37} cy={20} r={2.2} fill={INK} />
      <path d="M20 40c4 4 9 5 14 3" fill="none" stroke="#E5C800" strokeWidth={2.4} strokeLinecap="round" />
    </g>
  ),
  brooding: (
    <g transform="rotate(4 32 34)">
      <Cut d="M12 30h40l-4 22a4 4 0 01-4 3H20a4 4 0 01-4-3z" fill="#E4F0EF" />
      <circle cx={24} cy={25} r={6} fill={SUN} stroke="#fff" strokeWidth={2.5} />
      <circle cx={36} cy={22} r={7} fill={SUN} stroke="#fff" strokeWidth={2.5} />
      <circle cx={38} cy={20.5} r={1.3} fill={INK} />
      <circle cx={25.5} cy={23.5} r={1.1} fill={INK} />
    </g>
  ),
  fish: (
    <g transform="rotate(-6 32 34)">
      <Cut d="M10 36c0-10 10-18 22-18 9 0 15 4 18 9l8-6v22l-8-6c-3 5-9 9-18 9-12 0-22-4-22-10z" fill={TEAL} />
      <circle cx={21} cy={32} r={2.6} fill="#fff" />
      <path d="M30 26c3 3 3 12 0 16" fill="none" stroke="#0F7A7B" strokeWidth={2.4} strokeLinecap="round" />
    </g>
  ),
  cow: (
    <g transform="rotate(5 32 34)">
      <Cut d="M14 24c0-6 5-10 10-10h16c5 0 10 4 10 10v8c0 10-8 18-18 18s-18-8-18-18z" fill="#C9A27A" />
      <path d="M14 20l-6-6M50 20l6-6" stroke="#8A6A4A" strokeWidth={3.5} strokeLinecap="round" />
      <ellipse cx={32} cy={40} rx={8} ry={6} fill="#E8CDB0" />
      <circle cx={24} cy={28} r={2.2} fill={INK} />
      <circle cx={40} cy={28} r={2.2} fill={INK} />
    </g>
  ),
  feed: (
    <g transform="rotate(-5 32 34)">
      <Cut d="M20 16h24l-2 6c6 4 10 12 10 20 0 8-6 14-20 14S12 50 12 42c0-8 4-16 10-20z" fill="#E9D2A6" />
      <rect x={22} y={32} width={20} height={12} rx={3} fill={TEAL} />
    </g>
  ),
  crate: (
    <g transform="rotate(5 32 34)">
      <Cut d={rect(9, 18, 46, 32, 7)} fill={TEAL} />
      {[21, 32, 43].map((x) => (
        <circle key={`a${x}`} cx={x} cy={28} r={4.5} fill="#F4D7A8" />
      ))}
      {[21, 32].map((x) => (
        <circle key={`b${x}`} cx={x} cy={40} r={4.5} fill="#F4D7A8" />
      ))}
      <circle cx={43} cy={40} r={4.5} fill="#0F6C6D" />
    </g>
  ),
  tag: (
    <g transform="rotate(-12 32 32)">
      <Cut d="M12 22a6 6 0 016-6h22l14 16-14 16H18a6 6 0 01-6-6z" fill={SUN} />
      <circle cx={42} cy={32} r={3} fill="#fff" />
      <path d="M21 38V26l9 12V26M18.5 30.5h14M18.5 34h14" fill="none" stroke={INK} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </g>
  ),
  receipt: (
    <>
      <g transform="rotate(4 32 32)">
        <Cut d="M17 8h30v48l-5-4-5 4-5-4-5 4-5-4-5 4z" fill="#F3F5F4" />
        <path d="M23 19h18M23 26h18M23 33h11" fill="none" stroke="#8D9893" strokeWidth={2.4} strokeLinecap="round" />
      </g>
      <circle cx={47} cy={44} r={9} fill="#0E8A5F" stroke="#fff" strokeWidth={3} />
      <path d="M43 44.2l2.8 2.8 5.2-5.4" fill="none" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  pond: (
    <>
      <ellipse cx={32} cy={40} rx={26} ry={15} fill={SHADOW} />
      <ellipse cx={32} cy={38} rx={26} ry={15} fill="#fff" />
      <ellipse cx={32} cy={38} rx={23} ry={12.5} fill="#DCEFEC" stroke={TEAL} strokeWidth={2} />
      <path d="M21 37c4-5.2 10.4-6 16-2.4l5.2-3.2-1.2 6 1.2 6-5.2-3.2c-5.6 3.6-12 2.8-16-3.2z" fill={TEAL} />
    </>
  ),
  dashboard: (
    <g transform="rotate(-4 32 32)">
      <Cut d={rect(10, 10, 44, 44, 10)} fill={TEAL} />
      <rect x={17} y={17} width={13} height={13} rx={3.5} fill={SUN} />
      <rect x={34} y={17} width={13} height={13} rx={3.5} fill="#fff" opacity={0.9} />
      <rect x={17} y={34} width={13} height={13} rx={3.5} fill="#fff" opacity={0.9} />
      <rect x={34} y={34} width={13} height={13} rx={3.5} fill="#fff" opacity={0.9} />
    </g>
  ),
  inventory: (
    <g transform="rotate(4 32 32)">
      <Cut d="M32 8l22 10v28L32 56 10 46V18z" fill="#D9B98C" />
      <path d="M10 18l22 10 22-10M32 28v28" fill="none" stroke="#B8935F" strokeWidth={2.2} strokeLinejoin="round" />
      <path d="M21 13.5l22 10" stroke="#fff" strokeWidth={3} opacity={0.6} />
    </g>
  ),
  customers: (
    <g transform="rotate(-5 32 34)">
      <Cut d="M22 14a8 8 0 110 16 8 8 0 010-16zM8 50c0-9 6-15 14-15s14 6 14 15zM42 18a7 7 0 110 14 7 7 0 010-14zM34 50c0-2 0-4-1-6 2-5 5-8 9-8 7 0 12 5 12 14z" fill="#E4F0EF" />
      <circle cx={22} cy={22} r={8} fill={TEAL} />
      <path d="M8 50c0-9 6-15 14-15s14 6 14 15z" fill={TEAL} />
      <circle cx={42} cy={25} r={7} fill="#7FB6B3" />
      <path d="M34 50c0-2 0-4-1-6 2-5 5-8 9-8 7 0 12 5 12 14z" fill="#7FB6B3" />
    </g>
  ),
  payments: (
    <g transform="rotate(-8 32 32)">
      <Cut d={rect(7, 16, 50, 32, 6)} fill="#0E8A5F" />
      <circle cx={32} cy={32} r={9} fill="#7FD1AE" />
      <path d="M28 37V27l8 10V27M26 31h12M26 33.5h12" fill="none" stroke="#0E5A3F" strokeWidth={1.8} strokeLinecap="round" />
      <circle cx={15} cy={24} r={2.5} fill="#7FD1AE" />
      <circle cx={49} cy={40} r={2.5} fill="#7FD1AE" />
    </g>
  ),
  finance: (
    <g transform="rotate(5 32 32)">
      <Cut d={rect(14, 8, 36, 48, 7)} fill="#3B465C" />
      <rect x={19} y={13} width={26} height={11} rx={3} fill="#C9F0E0" />
      {[0, 1, 2].map((r) =>
        [0, 1, 2].map((c) => <rect key={`${r}${c}`} x={19 + c * 9.5} y={29 + r * 8.5} width={7} height={6} rx={1.8} fill={r === 2 && c === 2 ? SUN : "#8E99B0"} />)
      )}
    </g>
  ),
  reports: (
    <g transform="rotate(-4 32 32)">
      <Cut d={rect(9, 9, 46, 46, 9)} fill="#fff" />
      <rect x={9} y={9} width={46} height={46} rx={9} fill="#fff" stroke="#E8ECEA" strokeWidth={1.5} />
      <rect x={17} y={33} width={7} height={14} rx={2} fill="#7FB6B3" />
      <rect x={28.5} y={24} width={7} height={23} rx={2} fill={TEAL} />
      <rect x={40} y={17} width={7} height={30} rx={2} fill={SUN} stroke="#E5C800" strokeWidth={1} />
    </g>
  ),
  team: (
    <g transform="rotate(6 32 32)">
      <Cut d={rect(13, 10, 38, 46, 7)} fill="#E4F0EF" />
      <rect x={26} y={6} width={12} height={8} rx={2} fill="#8D9893" />
      <circle cx={32} cy={28} r={7} fill={TEAL} />
      <path d="M20 47c1-7 6-10 12-10s11 3 12 10z" fill={TEAL} />
    </g>
  ),
  activity: (
    <g transform="rotate(-5 32 32)">
      <Cut d={rect(13, 10, 38, 46, 6)} fill="#FFF7D6" />
      <rect x={24} y={7} width={16} height={8} rx={3} fill="#B8610F" />
      <path d="M20 26h24M20 34h24M20 42h14" stroke="#B8935F" strokeWidth={2.4} strokeLinecap="round" />
    </g>
  ),
  email: (
    <g transform="rotate(5 32 32)">
      <Cut d={rect(8, 16, 48, 34, 6)} fill="#fff" />
      <rect x={8} y={16} width={48} height={34} rx={6} fill="#fff" stroke="#E8ECEA" strokeWidth={1.5} />
      <path d="M10 19l22 16 22-16" fill="none" stroke={TEAL} strokeWidth={3} strokeLinejoin="round" />
      <circle cx={50} cy={17} r={6} fill="#C7264B" stroke="#fff" strokeWidth={2.5} />
    </g>
  ),
  settings: (
    <g transform="rotate(10 32 32)">
      <Cut
        d="M28 8h8l1.5 6 5 2 5.5-3 5.5 5.5-3 5.5 2 5 6 1.5v8l-6 1.5-2 5 3 5.5-5.5 5.5-5.5-3-5 2L36 56h-8l-1.5-6-5-2-5.5 3-5.5-5.5 3-5.5-2-5L6 36v-8l6-1.5 2-5-3-5.5 5.5-5.5 5.5 3 5-2z"
        fill="#8D9893"
      />
      <circle cx={32} cy={32} r={9} fill="#fff" />
      <circle cx={32} cy={32} r={4} fill="#5E6B66" />
    </g>
  ),
  truck: (
    <g transform="rotate(-4 32 34)">
      <Cut d="M6 20h30v24H6zM36 28h12l8 8v8H36z" fill={TEAL} />
      <rect x={40} y={31} width={7} height={6} rx={1.5} fill="#DCEFEC" />
      <circle cx={17} cy={46} r={5.5} fill={INK} stroke="#fff" strokeWidth={2.5} />
      <circle cx={46} cy={46} r={5.5} fill={INK} stroke="#fff" strokeWidth={2.5} />
      <rect x={10} y={25} width={14} height={6} rx={2} fill={SUN} />
    </g>
  ),
};

/** A sticker icon at the given size. */
export function Sticker({ name, size = 22, className = "" }: { name: StickerName; size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className={`shrink-0 ${className}`}>
      {DRAW[name]}
    </svg>
  );
}
