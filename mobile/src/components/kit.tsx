import { Link, type Href } from "expo-router";
import { Children, Fragment, type ReactNode } from "react";
import { Pressable, TextInput, View, type ViewStyle } from "react-native";
import Svg, { Path } from "react-native-svg";

import { Text } from "@/components/text";
import { num } from "@/farm/day";
import { color, family, font, panel, radius, space } from "@/theme";

/** 2.5 → "2.5", 3 → "3": what a stepper puts back in its box. */
export const show = (n: number) => String(Math.round(n * 10) / 10);

/** A screen's own title, with a quiet line over and under it. */
export function PageTitle({ title, eyebrow, sub, right }: { title: string; eyebrow?: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "flex-end", gap: space.md, paddingHorizontal: space.xs }}>
      <View style={{ flex: 1, gap: 4 }}>
        {eyebrow ? <Text style={{ fontSize: font.small, color: color.muted }}>{eyebrow}</Text> : null}
        <Text accessibilityRole="header" style={{ fontSize: font.heading, lineHeight: 34, fontWeight: "600", letterSpacing: -0.5, color: color.ink }}>
          {title}
        </Text>
        {typeof sub === "string" ? <Text style={{ fontSize: font.label, lineHeight: 20, color: color.body }}>{sub}</Text> : sub}
      </View>
      {right}
    </View>
  );
}

/** A small label over a group of panels. */
export function Label({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: space.xs, marginTop: space.xs }}>
      <Text style={{ fontSize: font.small, fontWeight: "500", color: color.muted }}>{children}</Text>
      {right}
    </View>
  );
}

/** A heading over a group, bigger than Label: "Needs you today". */
export function Heading({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", paddingHorizontal: space.xs, marginTop: space.xs }}>
      <Text style={{ fontSize: 17, fontWeight: "600", letterSpacing: -0.2, color: color.ink }}>{children}</Text>
      {right}
    </View>
  );
}

const TONE = {
  good: [color.goodSoft, color.good],
  warn: [color.warnSoft, color.warn],
  bad: [color.badSoft, color.bad],
  brand: [color.brandSoft, color.brand],
  plain: [color.sunken, color.body],
} as const;
export type Tone = keyof typeof TONE;

/** A small rounded label: "Not yet", "On hold", "07:42". */
export function Pill({ tone = "plain", children, tick }: { tone?: Tone; children: string; tick?: boolean }) {
  const [bg, ink] = TONE[tone];
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, backgroundColor: bg, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, alignSelf: "flex-start" }}>
      {tick ? <Tick size={11} tint={ink} /> : null}
      <Text style={{ fontSize: 12, fontWeight: "500", color: ink }}>{children}</Text>
    </View>
  );
}

export function Tick({ size = 14, tint = "#ffffff" }: { size?: number; tint?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 14 14">
      <Path d="M3 7.3l2.6 2.6L11 4.5" fill="none" stroke={tint} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

export function Chevron({ tint = color.muted, size = 16, back }: { tint?: string; size?: number; back?: boolean }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 16 16">
      <Path d={back ? "M10 4L6 8l4 4" : "M6 4l4 4-4 4"} fill="none" stroke={tint} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

/** Where a line of entry stands: filled in, needing care, or still to do. */
export function Status({ state, size = 26 }: { state: "done" | "danger" | "todo"; size?: number }) {
  if (state === "todo") return <View accessibilityLabel="Not filled in" style={{ width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: "#c4cdcc" }} />;
  const done = state === "done";
  return (
    <View accessibilityLabel={done ? "Filled in" : "Needs attention"} style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: done ? color.good : color.bad, alignItems: "center", justifyContent: "center" }}>
      {done ? <Tick size={size * 0.54} /> : <Text style={{ color: "#fff", fontSize: size * 0.58, fontWeight: "700", lineHeight: size * 0.7 }}>!</Text>}
    </View>
  );
}

/** Panels of rows, divided by hairlines. */
export function List({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const rows = Children.toArray(children).filter(Boolean);
  return (
    <View style={[{ ...panel, overflow: "hidden" }, style]}>
      {rows.map((r, i) => (
        <Fragment key={i}>
          {i ? <View style={{ height: 1, backgroundColor: color.line }} /> : null}
          {r}
        </Fragment>
      ))}
    </View>
  );
}

type RowProps = {
  title: string;
  sub?: string;
  subTone?: Tone;
  lead?: ReactNode;
  trail?: ReactNode;
  href?: Href;
  onPress?: () => void;
  chevron?: boolean;
};

/** One row in a List: something on the left, a title and a line under it, something on the right. */
export function Row({ title, sub, subTone, lead, trail, href, onPress, chevron }: RowProps) {
  const body = (pressed: boolean) => (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, backgroundColor: pressed ? color.sunken : color.card }}>
      {lead}
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={{ fontSize: font.label + 1, lineHeight: 20, fontWeight: "500", color: color.ink }}>{title}</Text>
        {sub ? <Text style={{ fontSize: font.small, lineHeight: 17, color: subTone ? TONE[subTone][1] : color.muted }}>{sub}</Text> : null}
      </View>
      {trail}
      {chevron || href ? <Chevron /> : null}
    </View>
  );
  if (href)
    return (
      <Link href={href} asChild>
        <Pressable accessibilityRole="link">{({ pressed }) => body(pressed)}</Pressable>
      </Link>
    );
  if (onPress)
    return (
      <Pressable accessibilityRole="button" onPress={onPress}>
        {({ pressed }) => body(pressed)}
      </Pressable>
    );
  return body(false);
}

/** A small square with an icon in it, tinted by tone: the start of an alert row. */
export function Badge({ tone, children }: { tone: Tone; children: ReactNode }) {
  return <View style={{ width: 32, height: 32, borderRadius: 10, backgroundColor: TONE[tone][0], alignItems: "center", justifyContent: "center" }}>{children}</View>;
}

/** A bar showing a share of something: feed left, birds alive, a house's laying rate. */
export function Bar({ pct, tint = color.brand, height = 6 }: { pct: number; tint?: string; height?: number }) {
  return (
    <View style={{ height, borderRadius: height, backgroundColor: color.sunken, overflow: "hidden" }}>
      <View style={{ width: `${Math.max(0, Math.min(100, pct))}%`, height, borderRadius: height, backgroundColor: tint }} />
    </View>
  );
}

/** Pick one of a few, as a strip of segments: Today / Week / Month, Eggs / Cracked eggs. */
export function Segments<T extends string | number>({ value, onChange, options, label }: { value: T; onChange: (v: T) => void; options: { value: T; label: string }[]; label?: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={{ flexDirection: "row", gap: 4, padding: 4, borderRadius: 12, backgroundColor: color.sunken }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable
            key={String(o.value)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            onPress={() => onChange(o.value)}
            style={{ flex: 1, minHeight: 38, borderRadius: 9, alignItems: "center", justifyContent: "center", backgroundColor: on ? color.card : "transparent", boxShadow: on ? "0 1px 2px rgba(17,24,20,0.08)" : undefined }}>
            <Text style={{ fontSize: font.label, fontWeight: on ? "600" : "400", color: on ? color.ink : color.body }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A figure with big − and + either side, for wet hands; the middle can still be typed in. */
export function Stepper({ label, value, onChange, step = 1, decimal, big, minWidth = 136 }: { label: string; value: string; onChange: (v: string) => void; step?: number; decimal?: boolean; big?: boolean; minWidth?: number }) {
  const bump = (by: number) => onChange(show(Math.max(0, num(value) + by)));
  const key = (sign: "−" | "+", by: number) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${sign === "+" ? "More" : "Less"} ${label.toLowerCase()}`}
      onPress={() => bump(by)}
      hitSlop={4}
      style={({ pressed }) => ({ width: big ? 46 : 40, height: big ? 48 : 44, borderRadius: 10, borderCurve: "continuous", backgroundColor: pressed ? color.brandSoft : color.card, alignItems: "center", justifyContent: "center" })}>
      <Text style={{ fontSize: 22, color: color.body, lineHeight: 26 }}>{sign}</Text>
    </Pressable>
  );
  return (
    <View style={{ flex: 1, minWidth, gap: 6 }}>
      <Text style={{ fontSize: 12, color: color.muted }} numberOfLines={1}>
        {label}
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 2, borderRadius: radius.sm, borderCurve: "continuous", padding: 5, backgroundColor: color.sunken, minHeight: big ? 60 : 56 }}>
        {key("−", -step)}
        <TextInput
          accessibilityLabel={label}
          value={value}
          onChangeText={onChange}
          placeholder="0"
          placeholderTextColor={color.faint}
          keyboardType={decimal ? "decimal-pad" : "number-pad"}
          inputMode={decimal ? "decimal" : "numeric"}
          selectTextOnFocus
          style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: value.length > 4 ? 17 : big ? 26 : 22, fontFamily: family["600"], color: color.ink, fontVariant: ["tabular-nums"], paddingVertical: 4 }}
        />
        {key("+", step)}
      </View>
    </View>
  );
}

/** A plain number box in the same well as a stepper, for figures too big to step (water in litres, a price). */
export function NumberBox({ label, value, onChange, decimal, width, placeholder }: { label: string; value: string; onChange: (v: string) => void; decimal?: boolean; width?: number; placeholder?: string }) {
  return (
    <View style={{ gap: 6, ...(width ? { width } : { flex: 1, minWidth: 90 }) }}>
      <Text style={{ fontSize: 12, color: color.muted }} numberOfLines={1}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        value={value}
        onChangeText={onChange}
        placeholder={placeholder ?? "0"}
        placeholderTextColor={color.faint}
        keyboardType={decimal ? "decimal-pad" : "number-pad"}
        inputMode={decimal ? "decimal" : "numeric"}
        selectTextOnFocus
        style={{ minHeight: 56, borderRadius: radius.sm, borderCurve: "continuous", backgroundColor: color.sunken, textAlign: "center", fontSize: value.length > 6 ? 18 : 22, fontFamily: family["600"], color: color.ink, fontVariant: ["tabular-nums"], paddingHorizontal: space.sm }}
      />
    </View>
  );
}

/** Small caps over a group of fields in a card: EGGS, FEED AND WATER. */
export function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <View style={{ gap: space.sm }}>
      <Text style={{ fontSize: 12, fontWeight: "600", letterSpacing: 0.5, color: color.muted }}>{title.toUpperCase()}</Text>
      {children}
    </View>
  );
}

/** Fields side by side. */
export function Across({ children, gap = 10 }: { children: ReactNode; gap?: number }) {
  return <View style={{ flexDirection: "row", flexWrap: "wrap", gap }}>{children}</View>;
}

/** A short coloured note inside a card: "70% laying, down from 78% last week". */
export function Note({ tone, children }: { tone: Tone; children: string }) {
  const [bg, ink] = TONE[tone];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 10, paddingHorizontal: space.md, paddingVertical: 10 }}>
      <Text style={{ fontSize: font.small, lineHeight: 18, color: ink }}>{children}</Text>
    </View>
  );
}

/** A teal panel with one big figure: the headline of a screen. */
export function Hero({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[{ backgroundColor: color.brand, borderRadius: radius.lg, borderCurve: "continuous", padding: 20, gap: 16 }, style]}>{children}</View>;
}

/** The totals over a save button: "27 kg feed · 2 dead" and "2 of 3 ponds". */
export function Totals({ left, right }: { left: ReactNode; right?: string }) {
  return (
    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md, paddingHorizontal: space.xs }}>
      <View style={{ flex: 1 }}>{typeof left === "string" ? <Text style={{ fontSize: font.small, color: color.body }}>{left}</Text> : left}</View>
      {right ? <Text style={{ fontSize: font.small, color: color.muted }}>{right}</Text> : null}
    </View>
  );
}
