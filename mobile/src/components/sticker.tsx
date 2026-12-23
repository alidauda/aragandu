import type { ReactNode } from "react";
import Svg, { Circle, Ellipse, G, Path, Rect } from "react-native-svg";

import { color } from "@/theme";

/**
 * The farm's sticker icons: each thing drawn in colour with a white edge and
 * a little lift, tilted as if pressed on by hand.
 */
export type StickerName = "egg" | "crate" | "tag" | "receipt" | "chick" | "brooding" | "fish" | "pond" | "cow" | "feed";

const EGG = "M32 8c10 0 18 15 18 28a18 18 0 01-36 0C14 23 22 8 32 8z";
const CHICK = "M33 12a11 11 0 0110.6 13.9C49 28.5 52 34 52 39c0 9-8.5 14-20 14s-20-5-20-14c0-6 4-11 10.5-13.5A11 11 0 0133 12z";
const FISH = "M10 36c0-10 10-18 22-18 9 0 15 4 18 9l8-6v22l-8-6c-3 5-9 9-18 9-12 0-22-4-22-10z";
const TAG = "M12 22a6 6 0 016-6h22l14 16-14 16H18a6 6 0 01-6-6z";
const RECEIPT = "M17 8h30v48l-5-4-5 4-5-4-5 4-5-4-5 4z";
const SACK = "M20 16h24l-2 6c6 4 10 12 10 20 0 8-6 14-20 14S12 50 12 42c0-8 4-16 10-20z";
const COW = "M14 24c0-6 5-10 10-10h16c5 0 10 4 10 10v8c0 10-8 18-18 18s-18-8-18-18z";

/** A shape with its white edge and a soft shadow under it. */
function Cut({ d, fill, edge = 6 }: { d: string; fill: string; edge?: number }) {
  return (
    <>
      <Path d={d} fill="rgba(17,24,20,0.14)" stroke="rgba(17,24,20,0.14)" strokeWidth={edge} strokeLinejoin="round" transform="translate(0 2.5)" />
      <Path d={d} fill="#ffffff" stroke="#ffffff" strokeWidth={edge} strokeLinejoin="round" />
      <Path d={d} fill={fill} />
    </>
  );
}

const DRAW: Record<StickerName, ReactNode> = {
  egg: (
    <G transform="rotate(-8 32 34)">
      <Cut d={EGG} fill="#f4d7a8" />
      <Path d="M24 22c2-4 5-7 8-8" fill="none" stroke="#ffffff" strokeWidth={3} strokeLinecap="round" opacity={0.8} />
      <Path d="M18 40c4 2 9 3 14 3s10-1 14-3" fill="none" stroke="#e2ba7c" strokeWidth={2} strokeLinecap="round" />
    </G>
  ),
  crate: (
    <G transform="rotate(5 32 34)">
      <Rect x={9} y={20.5} width={46} height={32} rx={7} fill="rgba(17,24,20,0.14)" stroke="rgba(17,24,20,0.14)" strokeWidth={6} />
      <Rect x={9} y={18} width={46} height={32} rx={7} fill="#ffffff" stroke="#ffffff" strokeWidth={6} />
      <Rect x={9} y={18} width={46} height={32} rx={7} fill={color.brand} />
      {[21, 32, 43].map((x) => (
        <Circle key={`a${x}`} cx={x} cy={28} r={4.5} fill="#f4d7a8" />
      ))}
      {[21, 32].map((x) => (
        <Circle key={`b${x}`} cx={x} cy={40} r={4.5} fill="#f4d7a8" />
      ))}
      <Circle cx={43} cy={40} r={4.5} fill="#0f6c6d" />
    </G>
  ),
  tag: (
    <G transform="rotate(-12 32 32)">
      <Cut d={TAG} fill={color.sun} />
      <Circle cx={42} cy={32} r={3} fill="#ffffff" />
      <Path d="M21 38V26l9 12V26M18.5 30.5h14M18.5 34h14" fill="none" stroke={color.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </G>
  ),
  receipt: (
    <>
      <G transform="rotate(4 32 32)">
        <Cut d={RECEIPT} fill={color.sunken} />
        <Path d={RECEIPT} fill="none" stroke={color.lineStrong} strokeWidth={1.5} strokeLinejoin="round" />
        <Path d="M23 19h18M23 26h18M23 33h11" fill="none" stroke={color.muted} strokeWidth={2.4} strokeLinecap="round" />
      </G>
      <Circle cx={47} cy={44} r={9} fill={color.good} stroke="#ffffff" strokeWidth={3} />
      <Path d="M43 44.2l2.8 2.8 5.2-5.4" fill="none" stroke="#ffffff" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  chick: (
    <G transform="rotate(6 32 34)">
      <Cut d={CHICK} fill={color.sun} />
      <Path d="M43 21l7 2.5-7 2.5z" fill="#e8862a" />
      <Circle cx={37} cy={20} r={2.2} fill={color.ink} />
      <Path d="M20 40c4 4 9 5 14 3" fill="none" stroke="#e5c800" strokeWidth={2.4} strokeLinecap="round" />
    </G>
  ),
  brooding: (
    <G transform="rotate(4 32 34)">
      <Cut d="M12 30h40l-4 22a4 4 0 01-4 3H20a4 4 0 01-4-3z" fill={color.brandSoft} />
      <Circle cx={24} cy={25} r={6} fill={color.sun} stroke="#ffffff" strokeWidth={2.5} />
      <Circle cx={36} cy={22} r={7} fill={color.sun} stroke="#ffffff" strokeWidth={2.5} />
      <Circle cx={38} cy={20.5} r={1.3} fill={color.ink} />
      <Circle cx={25.5} cy={23.5} r={1.1} fill={color.ink} />
    </G>
  ),
  fish: (
    <G transform="rotate(-6 32 34)">
      <Cut d={FISH} fill={color.brand} />
      <Circle cx={21} cy={32} r={2.6} fill="#ffffff" />
      <Path d="M30 26c3 3 3 12 0 16" fill="none" stroke="#0f7a7b" strokeWidth={2.4} strokeLinecap="round" />
    </G>
  ),
  pond: (
    <>
      <Ellipse cx={32} cy={40} rx={26} ry={15} fill="rgba(17,24,20,0.12)" />
      <Ellipse cx={32} cy={38} rx={26} ry={15} fill="#ffffff" />
      <Ellipse cx={32} cy={38} rx={23} ry={12.5} fill="#dcefec" stroke={color.brand} strokeWidth={2} />
      <Path d="M21 37c4-5.2 10.4-6 16-2.4l5.2-3.2-1.2 6 1.2 6-5.2-3.2c-5.6 3.6-12 2.8-16-3.2z" fill={color.brand} />
      <Circle cx={24.8} cy={36.6} r={1.6} fill="#ffffff" />
    </>
  ),
  cow: (
    <G transform="rotate(5 32 34)">
      <Cut d={COW} fill="#c9a27a" />
      <Path d="M14 20l-6-6M50 20l6-6" stroke="#8a6a4a" strokeWidth={3.5} strokeLinecap="round" />
      <Ellipse cx={32} cy={40} rx={8} ry={6} fill="#e8cdb0" />
      <Circle cx={24} cy={28} r={2.2} fill={color.ink} />
      <Circle cx={40} cy={28} r={2.2} fill={color.ink} />
    </G>
  ),
  feed: (
    <G transform="rotate(-5 32 34)">
      <Cut d={SACK} fill="#e9d2a6" />
      <Path d="M22 16l-2-5h24l-2 5" fill="#d9bc85" />
      <Rect x={22} y={32} width={20} height={12} rx={3} fill={color.brand} />
    </G>
  ),
};

/** A sticker icon at the given size (it's drawn on a 64-unit square). */
export function Sticker({ name, size = 44 }: { name: StickerName; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 64 64">
      {DRAW[name]}
    </Svg>
  );
}
