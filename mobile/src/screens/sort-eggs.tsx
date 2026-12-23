import { useState } from "react";
import { View } from "react-native";

import { crackedInStore, eggStock, fmtEggs, fmtK, ungradedEggs } from "@farm/erp/derive";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { DayChips } from "@/components/day-chips";
import { Across, Hero, Label, Note, NumberBox, PageTitle, Stepper, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Sticker } from "@/components/sticker";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { useFarm } from "@/farm/store";
import { useSend } from "@/hooks/use-send";
import { B } from "@/screens/layers-daily";
import { color, font, panel, space } from "@/theme";

/** "127 crates · 21 pcs" split into its big figure and the rest. */
function split(eggs: number, per: number) {
  const n = Math.max(0, Math.round(eggs));
  const crates = Math.floor(n / per);
  const pcs = n % per;
  return crates ? { big: fmtK(crates), rest: `crate${crates === 1 ? "" : "s"}${pcs ? ` · ${pcs} pcs` : ""}` } : { big: String(pcs), rest: "pcs" };
}

/** A small panel with one figure: what the store will hold. */
function After({ label, big, rest, extra }: { label: string; big: string; rest?: string; extra?: string }) {
  return (
    <View style={{ ...panel, flex: 1, minWidth: 140, padding: space.lg, gap: 4 }}>
      <Text style={{ fontSize: font.small, color: color.body }}>{label}</Text>
      <Text style={{ fontSize: 20, fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] }}>
        {big}
        {rest ? <Text style={{ fontSize: font.small, fontWeight: "400", color: color.muted }}>{` ${rest}`}</Text> : null}
        {extra ? <Text style={{ fontSize: font.small, fontWeight: "500", color: color.good }}>{` ${extra}`}</Text> : null}
      </Text>
    </View>
  );
}

/** Sorting collected eggs into the store: good crates, and what cracked on the way. */
export function SortEggs({ S }: { S: ErpData }) {
  const { online } = useFarm();
  const today = farmDay();
  const [day, setDay] = useState(today);
  const [crates, setCrates] = useState("");
  const [crackCrates, setCrackCrates] = useState("");
  const [crackPieces, setCrackPieces] = useState("");
  const { busy, message, send, problem } = useSend();
  const per = S.eggsPerCrate;
  const ungraded = ungradedEggs(S.prodLog, S.eggMoves, per);
  const cracked = crackedInStore(S.prodLog, S.invoices, per, S.eggMoves);
  const stock = eggStock(S.eggMoves, S.invoices);

  const save = () => {
    const [n, cc, cp] = [crates, crackCrates, crackPieces].map(num);
    if (![n, cc, cp].every((x) => Number.isInteger(x) && x >= 0)) return problem("Enter whole numbers.");
    const cracks = cc * per + cp;
    if (n + cracks <= 0) return problem("Enter the good crates, the cracks, or both.");
    // With no signal the figure may be old, so the website decides when the entry arrives.
    if (online && n * per + cracks > ungraded) return problem(`Only ${fmtEggs(Math.max(0, ungraded), per)} are waiting to be sorted.`);
    const detail = [dayName(day, today), n ? `${fmtK(n)} good crates` : null, cracks ? `${fmtEggs(cracks, per)} cracked` : null].filter(Boolean).join(" · ");
    void send("addEggMove", { type: "in", crates: n, cracked: cracks, reason: "", date: day }, { title: "Eggs sorted", detail }, () => {
      setCrates("");
      setCrackCrates("");
      setCrackPieces("");
    });
  };

  // How what's typed sits against what's waiting.
  const good = num(crates);
  const cracks = num(crackCrates) * per + num(crackPieces);
  const typed = good * per + cracks;
  const waiting = Math.max(0, ungraded);
  const left = waiting - typed;
  const head = split(waiting, per);
  const crackedAfter = split(Math.max(0, cracked) + (Number.isFinite(cracks) ? cracks : 0), per);
  const valid = Number.isFinite(typed) && typed > 0;

  return (
    <>
      <PageTitle eyebrow="Layers · sort eggs" title="Sort eggs" />
      <DayChips today={today} value={day} onChange={setDay} />
      {day !== today ? <Note tone="warn">{`Recording for ${dayName(day, today)}, not today.`}</Note> : null}

      <Hero style={{ flexDirection: "row", alignItems: "center", gap: space.lg }}>
        <Sticker name="crate" size={40} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ fontSize: font.small, color: color.onBrand }}>Collected, not yet sorted</Text>
          <Text style={{ fontSize: 26, lineHeight: 32, fontWeight: "600", color: "#ffffff", fontVariant: ["tabular-nums"] }}>
            {head.big}
            <Text style={{ fontSize: font.body, fontWeight: "400", color: color.onBrand }}>{` ${head.rest}`}</Text>
          </Text>
        </View>
      </Hero>

      <Card>
        <Stepper label="Good crates" value={crates} onChange={setCrates} big />
        <Across>
          <NumberBox label="Cracked crates" value={crackCrates} onChange={setCrackCrates} />
          <NumberBox label="Cracked pieces" value={crackPieces} onChange={setCrackPieces} />
        </Across>
        {valid ? (
          left === 0 ? (
            <Note tone="good">{`Matches the ${fmtEggs(waiting, per)} collected`}</Note>
          ) : left < 0 ? (
            <Note tone="bad">{`That's more than the ${fmtEggs(waiting, per)} waiting to be sorted`}</Note>
          ) : (
            <Note tone="plain">{`${fmtEggs(left, per)} still to sort after this`}</Note>
          )
        ) : (
          <Text style={{ fontSize: font.small, color: color.muted }}>{`A crate holds ${per} eggs.`}</Text>
        )}
      </Card>

      <Label>In the store after this</Label>
      <Across>
        <After label="Good crates" big={fmtK(stock + (Number.isFinite(good) ? good : 0))} extra={good > 0 ? `+${fmtK(good)}` : undefined} />
        <After label="Cracked" big={crackedAfter.big} rest={crackedAfter.rest} />
      </Across>

      <Totals
        left={
          <Text style={{ fontSize: font.small, lineHeight: 18, color: color.body }}>
            <B>{fmtK(good || 0)}</B>
            {" good · "}
            <B>{fmtK(num(crackCrates) || 0)}</B>
            {" cracked crates"}
          </Text>
        }
        right={valid && left === 0 ? "All sorted" : valid && left > 0 ? `${fmtEggs(left, per)} left` : undefined}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button label="Put in the store" onPress={save} busy={busy} />
    </>
  );
}
