/**
 * The farm's colours and sizes: a soft grey shell with white panels, the
 * farm's teal for action, and its sun yellow for one bright moment a screen.
 * Light only: it's read outdoors.
 */
export const color = {
  brand: "#055a5b",
  brandDark: "#03403f",
  brandSoft: "#e4f0ef",
  /** Text on the teal. */
  onBrand: "#bfdcda",
  /** The badge's yellow: small accents on the brand colour only. */
  sun: "#feea0d",
  ink: "#111814",
  body: "#5e6b66",
  muted: "#8d9893",
  /** Empty figures ("0" before anything is typed). */
  faint: "#b3bcb8",
  line: "#e8ecea",
  lineStrong: "#d7ddda",
  /** The page behind the panels. */
  bg: "#f7f8f7",
  card: "#ffffff",
  /** Wells inside a panel: steppers, inputs, chips. */
  sunken: "#f3f5f4",
  good: "#0e8a5f",
  goodSoft: "#e2f5ec",
  warn: "#b8610f",
  warnSoft: "#fdf0e3",
  bad: "#c7264b",
  badSoft: "#fde8ec",
  badLine: "#f3b9c4",
  /** Chart marks: teal for what's measured, amber for what's spent. */
  chart: "#055a5b",
  chartSoft: "#c9e0de",
  chart2: "#b8610f",
  grid: "#eef1ef",
} as const;

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24 } as const;
export const radius = { sm: 12, md: 16, lg: 20 } as const;

/** Text sizes. Inputs and buttons are large: they're used with wet or gloved hands. */
export const font = {
  small: 13,
  body: 15,
  label: 14,
  input: 18,
  title: 20,
  figure: 22,
  /** A screen's own title. */
  heading: 28,
} as const;

/** Inter, by weight (loaded in the root layout). */
export const family = {
  "400": "Inter_400Regular",
  "500": "Inter_500Medium",
  "600": "Inter_600SemiBold",
  "700": "Inter_700Bold",
} as const;

/** The family for a weight as written in a style ("600", "bold"…). */
export const familyFor = (weight: unknown) => {
  const w = weight === "bold" ? 700 : Number(weight) || 400;
  return w >= 700 ? family["700"] : w >= 600 ? family["600"] : w >= 500 ? family["500"] : family["400"];
};

/** Panels sit on the shell with a hairline, not a shadow. */
export const panel = { backgroundColor: color.card, borderRadius: radius.md, borderCurve: "continuous", borderWidth: 1, borderColor: color.line } as const;

/** Kept for the odd floating thing (a sticker's lift is drawn in the sticker). */
export const lift = "0 1px 2px rgba(17, 24, 20, 0.05)";
