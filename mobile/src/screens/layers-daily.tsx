import { useState, type ReactNode } from "react";
import { Pressable, useWindowDimensions, View } from "react-native";

import { addDays, ageOn, feedByType, fmtBags, fmtEggs, fmtK, layersFeedPosition, millFeed } from "@farm/erp/derive";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chips } from "@/components/chips";
import { DayChips } from "@/components/day-chips";
import { Grid } from "@/components/grid";
import { Across, Group, List, Note, NumberBox, PageTitle, Status, Stepper, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Sticker, type StickerName } from "@/components/sticker";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { feedChoices } from "@/farm/feed";
import { useFarm } from "@/farm/store";
import { useSend } from "@/hooks/use-send";
import { color, font, space } from "@/theme";

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Tuesday, 23 Dec": a dated entry screen's title. */
export function longDay(day: string) {
  const d = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** The top of a dated entry screen: what it is, the day as its title, and the days to pick from. */
export function DayHead({ eyebrow, today, day, onChange, sub }: { eyebrow: string; today: string; day: string; onChange: (d: string) => void; sub?: ReactNode }) {
  return (
    <>
      <PageTitle eyebrow={eyebrow} title={longDay(day)} sub={sub} />
      <DayChips today={today} value={day} onChange={onChange} />
      {day !== today ? <Note tone="warn">{`Recording for ${dayName(day, today)}, not today.`}</Note> : null}
    </>
  );
}

/** A quiet line under a title: feed on hand, turning amber when it runs short. */
export function Quiet({ children, tone }: { children: string; tone?: "warn" }) {
  return <Text style={{ fontSize: font.small, lineHeight: 18, color: tone ? color.warn : color.body }}>{children}</Text>;
}

/** A figure in bold inside a line of totals. */
export const B = ({ children }: { children: ReactNode }) => <Text style={{ fontWeight: "700", color: color.ink, fontSize: font.small }}>{children}</Text>;

/** A line's head: its sticker, what it is, a line under it, and where it stands. */
export function LineHead({ sticker, title, aside, sub, state }: { sticker: StickerName; title: string; aside?: string; sub: string; state: "done" | "danger" | "todo" }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: space.md }}>
      <Sticker name={sticker} size={40} />
      <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
        <Text style={{ fontSize: font.body, lineHeight: 20, fontWeight: "600", color: color.ink }}>
          {title}
          {aside ? <Text style={{ fontSize: font.body, fontWeight: "400", color: color.muted }}>{` · ${aside}`}</Text> : null}
        </Text>
        <Text style={{ fontSize: font.small, lineHeight: 16, color: color.muted }}>{sub}</Text>
      </View>
      <Status state={state} />
    </View>
  );
}

/** A compact row for a line already saved for the day: tap it to add more. */
export function DoneRow({ name, summary, onPress }: { name: string; summary: string; onPress: () => void }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityHint="Opens it to add more"
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, paddingVertical: 13, backgroundColor: pressed ? color.sunken : color.card })}>
      <Text style={{ fontSize: font.label, lineHeight: 18, fontWeight: "600", color: color.ink, minWidth: 44 }}>{name}</Text>
      <Text style={{ flex: 1, fontSize: font.small, lineHeight: 17, color: color.body }}>{summary}</Text>
      <Status state="done" size={22} />
    </Pressable>
  );
}

/** A line as typed: eggs in crates and loose pieces, feed in bags. */
type Line = { crates: string; pieces: string; rejects: string; feedType: number; feedBags: string; died: string; culled: string; litres: string };
const blank: Line = { crates: "", pieces: "", rejects: "", feedType: 0, feedBags: "", died: "", culled: "", litres: "" };

/**
 * Layers' whole day: one card for each flock in each house. It all saves
 * together, or none of it does — the same entry as the website's Daily entry.
 */
export function LayersDaily({ S }: { S: ErpData }) {
  const { online } = useFarm();
  const narrow = useWindowDimensions().width < 380;
  const today = farmDay();
  const [day, setDay] = useState(today);
  const [lines, setLines] = useState<Record<string, Line>>({});
  // Lines already saved for the day sit folded in a list until tapped.
  const [opened, setOpened] = useState<string[]>([]);
  const { busy, message, send, problem } = useSend();
  const bagKg = S.feedBagKg;
  const feed = layersFeedPosition(S.layersFeedDeliveries, S.feedSales, S.products, S.feedUse, S.today);

  // One line per flock and house it's in. A flock not placed yet can only lose birds.
  const rows = S.batches
    .filter((b) => b.st === "active")
    .flatMap((b) =>
      b.placements.length
        ? b.placements.map((p) => ({ key: `${b.batch}|${p.house}`, flock: b, batch: b.batch, house: p.house, birds: p.birds }))
        : [{ key: `${b.batch}|`, flock: b, batch: b.batch, house: "", birds: b.birds - b.mortality }]
    );
  const set = <F extends keyof Line>(key: string, field: F, v: Line[F]) => setLines({ ...lines, [key]: { ...blank, ...lines[key], [field]: v } });
  const types = feedChoices(S.products, feedByType(S.products, [...S.layersFeedDeliveries, ...millFeed(S.feedSales, S.products, "layers")], S.feedUse), bagKg);
  // Each line's feed type: what the flock last ate if there's still some, else the type there's most of — until changed.
  const typeOf = (r: { key: string; batch: string }) => {
    const last = S.feedUse.find((u) => u.batch === r.batch && u.product)?.product;
    return lines[r.key]?.feedType || (types.some((t) => t.value === last) ? last : types[0]?.value) || 0;
  };
  // What a line has on a day: eggs, feed and birds lost.
  const on = (r: { batch: string; house: string }, date: string) => {
    const eggs = S.prodLog.filter((p) => p.date === date && p.batch === r.batch && p.house === r.house).reduce((a, p) => a + p.eggs, 0);
    const kg = S.feedUse.filter((u) => u.date === date && u.batch === r.batch && u.house === r.house).reduce((a, u) => a + u.kg, 0);
    const lost = S.birdOuts.filter((o) => o.date === date && o.batch === r.batch && (o.house ?? "") === r.house && o.reason !== "sold").reduce((a, o) => a + o.birds, 0);
    return eggs || kg || lost ? { eggs, kg, lost } : null;
  };
  const summary = (x: { eggs: number; kg: number; lost: number }) =>
    [x.eggs ? fmtEggs(x.eggs, S.eggsPerCrate) : null, x.kg ? fmtBags(x.kg, bagKg) : null, x.lost ? `${x.lost} lost` : "no deaths"].filter(Boolean).join(" · ");
  // What each line had the day before, as a guide while typing.
  const before = (r: { batch: string; house: string }) => {
    const prev = on(r, addDays(day, -1));
    const parts = [prev?.eggs ? fmtEggs(prev.eggs, S.eggsPerCrate) : null, prev?.kg ? `${fmtBags(prev.kg, bagKg)} feed` : null].filter(Boolean);
    return parts.length ? `The day before: ${parts.join(" · ")}` : "";
  };
  // The share of hens laying over the week before, to set today's against.
  const weekRate = (r: { batch: string; house: string; birds: number }) => {
    const days = Array.from({ length: 7 }, (_, i) => addDays(day, -1 - i));
    const eggs = days.map((d) => S.prodLog.filter((p) => p.date === d && p.batch === r.batch && p.house === r.house).reduce((a, p) => a + p.eggs, 0)).filter((n) => n > 0);
    return eggs.length && r.birds ? eggs.reduce((a, n) => a + n, 0) / eggs.length / r.birds : null;
  };
  const eggsOf = (l?: Line) => num(l?.crates) * S.eggsPerCrate + num(l?.pieces);
  const filledIn = (l?: Line) => !!l && [l.crates, l.pieces, l.rejects, l.feedBags, l.litres, l.died, l.culled].some((v) => num(v) > 0);
  const totalEggs = rows.reduce((a, r) => a + eggsOf(lines[r.key]), 0);
  const totalKg = rows.reduce((a, r) => a + num(lines[r.key]?.feedBags) * bagKg, 0);
  const totalLost = rows.reduce((a, r) => a + num(lines[r.key]?.died) + num(lines[r.key]?.culled), 0);
  const ready = rows.filter((r) => filledIn(lines[r.key]) || on(r, day)).length;
  const folded = rows.filter((r) => on(r, day) && !filledIn(lines[r.key]) && !opened.includes(r.key));
  const open = rows.filter((r) => !folded.includes(r));

  const save = () => {
    for (const r of rows) {
      const l = lines[r.key];
      const where = `${r.batch}${r.house ? ` in ${r.house}` : ""}`;
      const all = [l?.crates, l?.pieces, l?.rejects, l?.died, l?.culled, l?.feedBags, l?.litres].map(num);
      if (all.some((n) => !Number.isFinite(n) || n < 0)) return problem(`${where}: enter numbers only.`);
      if (all.slice(0, 5).some((n) => !Number.isInteger(n))) return problem(`${where}: crates, pieces, rejects, mortality and culls are whole numbers.`);
      if (num(l?.rejects) > eggsOf(l)) return problem(`${where}: rejects can't exceed eggs collected.`);
      if (num(l?.died) + num(l?.culled) > r.birds) return problem(`${where} only has ${fmtK(r.birds)} birds.`);
    }
    // With no signal the feed figure may be old, so the website decides when the entry arrives.
    if (online && totalKg > Math.max(0, feed.stockKg) + 1e-9) return problem(`Only ${fmtBags(Math.max(0, feed.stockKg), bagKg)} of feed on hand.`);
    const filled = rows
      .map((r) => {
        const l = lines[r.key];
        return {
          batch: r.batch,
          house: r.house,
          eggs: eggsOf(l),
          rejects: num(l?.rejects),
          feedKg: num(l?.feedBags) * bagKg,
          feedProduct: num(l?.feedBags) ? typeOf(r) || undefined : undefined,
          litres: num(l?.litres),
          died: num(l?.died),
          culled: num(l?.culled),
        };
      })
      .filter((l) => l.eggs || l.rejects || l.feedKg || l.litres || l.died || l.culled);
    if (filled.length === 0) return problem("Fill in at least one figure.");
    const detail = [
      dayName(day, today),
      `${filled.length} ${filled.length === 1 ? "line" : "lines"}`,
      totalEggs ? fmtEggs(totalEggs, S.eggsPerCrate) : null,
      totalKg ? `${fmtBags(totalKg, bagKg)} feed` : null,
      totalLost ? `${totalLost} ${totalLost === 1 ? "bird" : "birds"} lost` : null,
    ]
      .filter(Boolean)
      .join(" · ");
    void send("addDailyRecords", { rows: filled, date: day }, { title: "Layers daily records", detail }, () => {
      setLines({});
      setOpened([]);
    });
  };

  if (rows.length === 0) {
    return (
      <>
        <PageTitle eyebrow="Layers · daily entry" title="No flocks on the farm" sub="Add a flock on the website (Layers → Flocks), then pull down to reload." />
      </>
    );
  }

  const stock = Math.max(0, feed.stockKg);
  return (
    <>
      <DayHead
        eyebrow="Layers · daily entry"
        today={today}
        day={day}
        onChange={setDay}
        sub={<Quiet tone={feed.daysCover && feed.daysCover < 7 ? "warn" : undefined}>{`${fmtBags(stock, bagKg)} of feed on hand${feed.daysCover ? ` · about ${feed.daysCover} days` : ""}`}</Quiet>}
      />

      {folded.length ? (
        <List>
          {folded.map((r) => (
            <DoneRow key={r.key} name={r.house || r.batch} summary={summary(on(r, day)!)} onPress={() => setOpened([...opened, r.key])} />
          ))}
        </List>
      ) : null}

      <Grid>
        {open.map((r) => {
          const l = lines[r.key] ?? blank;
          const saved = on(r, day);
          const filled = filledIn(l);
          const age = ageOn(r.flock, day);
          const sub = [`${fmtK(r.birds)} ${r.flock.inLay ? "hens" : "birds"}`, age !== null ? `week ${Math.floor(age / 7)}` : null].filter(Boolean).join(" · ");
          const eggs = eggsOf(l);
          const rate = eggs && r.birds ? eggs / r.birds : null;
          const usual = rate !== null ? weekRate(r) : null;
          const drop = rate !== null && usual !== null && usual - rate >= 0.05;
          const guide = r.house && !filled && !saved ? before(r) : "";
          return (
            <Card key={r.key} style={{ gap: space.lg }}>
              <LineHead sticker="egg" title={r.house || r.batch} aside={r.house ? r.batch : "not in a house yet"} sub={sub} state={filled || saved ? "done" : "todo"} />
              {r.house ? (
                <>
                  <Group title="Eggs">
                    <Across>
                      <Stepper label="Crates" value={l.crates} onChange={(v) => set(r.key, "crates", v)} minWidth={110} />
                      <NumberBox label="Pieces" value={l.pieces} onChange={(v) => set(r.key, "pieces", v)} width={narrow ? 64 : 74} />
                      <NumberBox label="Rejects" value={l.rejects} onChange={(v) => set(r.key, "rejects", v)} width={narrow ? 64 : 74} />
                    </Across>
                  </Group>
                  <Group title="Feed and water">
                    <Across>
                      <Stepper label="Feed (bags)" decimal step={0.5} value={l.feedBags} onChange={(v) => set(r.key, "feedBags", v)} />
                      <NumberBox label="Water (litres)" decimal value={l.litres} onChange={(v) => set(r.key, "litres", v)} />
                    </Across>
                    {num(l.feedBags) > 0 && types.length > 1 ? <Chips label="Feed type" value={typeOf(r)} onChange={(v) => set(r.key, "feedType", v)} options={types} /> : null}
                  </Group>
                </>
              ) : null}
              <Group title="Birds lost">
                <Across>
                  <Stepper label="Found dead" value={l.died} onChange={(v) => set(r.key, "died", v)} minWidth={120} />
                  <Stepper label="Culled" value={l.culled} onChange={(v) => set(r.key, "culled", v)} minWidth={120} />
                </Across>
              </Group>
              {drop ? <Note tone="warn">{`${Math.round(rate! * 100)}% laying, down from ${Math.round(usual! * 100)}% the week before`}</Note> : null}
              {saved ? (
                <Text style={{ fontSize: font.small, lineHeight: 18, color: color.good }}>{`Saved ${summary(saved)}. Anything entered now is added.`}</Text>
              ) : guide ? (
                <Text style={{ fontSize: font.small, lineHeight: 18, color: color.muted }}>{guide}</Text>
              ) : null}
            </Card>
          );
        })}
      </Grid>

      <Totals
        left={
          <Text style={{ fontSize: font.small, lineHeight: 18, color: color.body }}>
            <B>{totalEggs ? fmtEggs(totalEggs, S.eggsPerCrate) : "0 crates"}</B>
            {" · "}
            <B>{fmtBags(totalKg, bagKg)}</B>
            {" feed · "}
            <B>{fmtK(totalLost)}</B>
            {" dead"}
          </Text>
        }
        right={`${ready} of ${rows.length} ${rows.length === 1 ? "house" : "houses"}`}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button label={`Save ${day === today ? "today's" : `${dayName(day, today)}'s`} records`} onPress={save} busy={busy} />
    </>
  );
}
