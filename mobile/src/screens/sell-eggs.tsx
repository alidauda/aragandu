import { useEffect, useState } from "react";
import { Pressable, View } from "react-native";

import { canAct } from "@farm/access";
import { balance, crackedInStore, eggStock, fmtK, fmtN } from "@farm/erp/derive";
import { CRACKED, EGGS } from "@farm/erp/products";
import type { ErpData } from "@farm/erp/types";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { DayChips } from "@/components/day-chips";
import { Field } from "@/components/field";
import { Across, NumberBox, PageTitle, Segments, Stepper, Totals } from "@/components/kit";
import { Notice } from "@/components/notice";
import { Text } from "@/components/text";
import { dayName, farmDay, num } from "@/farm/day";
import { useFarm } from "@/farm/store";
import { useSend } from "@/hooks/use-send";
import { B } from "@/screens/layers-daily";
import { color, font, radius, space } from "@/theme";

/** How many buyers the list shows at once; typing a name narrows it. */
const SHOWN = 8;

/** A round choice mark, filled when chosen. */
function Radio({ on }: { on: boolean }) {
  return (
    <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: on ? 6 : 1.5, borderColor: on ? color.brand : color.lineStrong, backgroundColor: color.card }} />
  );
}

/** A sale at the gate: crates of eggs, or of cracked eggs, to a walk-in or a registered buyer. */
export function SellEggs({ S }: { S: ErpData }) {
  const { online } = useFarm();
  const today = farmDay();
  // Admins can switch walk-in sales off on the website; figures from before that setting count as on.
  const walkInsOn = S.walkIns !== false;
  const [day, setDay] = useState(today);
  const [product, setProduct] = useState<typeof EGGS | typeof CRACKED>(EGGS);
  const [who, setWho] = useState<"walkIn" | "buyer">(walkInsOn ? "walkIn" : "buyer");
  const [walkIn, setWalkIn] = useState("");
  const [cust, setCust] = useState<number | null>(null);
  const [find, setFind] = useState("");
  const [qty, setQty] = useState("");
  const [price, setPrice] = useState("");
  const { busy, message, send, problem } = useSend();

  // Switched off while the page is open: only registered buyers from now on.
  useEffect(() => {
    if (!walkInsOn) setWho("buyer");
  }, [walkInsOn]);

  const eggs = product === EGGS;
  const isAdmin = canAct(S.viewer.grants, "eggsales", "admin");
  const buyers = S.customers.filter((c) => !c.archived);
  const buyer = who === "buyer" ? buyers.find((c) => c.id === cust) : undefined;
  const matches = buyers.filter((c) => c.name.toLowerCase().includes(find.trim().toLowerCase()));
  const owes = (id: number) => S.invoices.filter((v) => v.cust === id && v.status === "pending").reduce((a, v) => a + balance(v), 0);
  const inStore = eggs ? eggStock(S.eggMoves, S.invoices) : Math.floor(Math.max(0, crackedInStore(S.prodLog, S.invoices, S.eggsPerCrate, S.eggMoves)) / S.eggsPerCrate);
  // Eggs sell at the crate price (the buyer's own, if they have one); cracks at a price agreed each time.
  const unitPrice = eggs ? (num(price) > 0 && isAdmin ? num(price) : (buyer?.price ?? S.cratePrice)) : num(price);

  const save = () => {
    const n = num(qty);
    if (who === "walkIn" && !walkInsOn) return problem("Walk-in sales are switched off. Choose a registered buyer.");
    if (who === "walkIn" && !walkIn.trim()) return problem("Enter the walk-in buyer's name.");
    if (who === "buyer" && !buyer) return problem("Choose the buyer.");
    if (!Number.isInteger(n) || n <= 0) return problem("Enter a whole number of crates.");
    if (!eggs && !(num(price) > 0)) return problem("Enter the price per crate.");
    if (eggs && !unitPrice) return problem("The crate price hasn't been set. An admin sets it on the website (Layers → Sales).");
    // With no signal the store figure may be old, so the website decides when the entry arrives.
    if (online && n > inStore) return problem(`Only ${fmtK(inStore)} crates ${eggs ? "" : "of cracked eggs "}in store.`);
    const name = buyer?.name ?? walkIn.trim();
    const input = {
      cust: buyer?.id ?? null,
      walkIn: buyer ? "" : walkIn.trim(),
      product,
      qty: n,
      // Eggs carry a price only when an admin sets one; cracks always do.
      price: eggs ? (num(price) > 0 && isAdmin ? num(price) : undefined) : num(price),
      date: day,
    };
    const detail = `${dayName(day, today)} · ${fmtK(n)} crates${eggs ? "" : " cracked"} to ${name} · ${fmtN(n * unitPrice)}`;
    void send("addInvoice", input, { title: "Sale", detail }, () => {
      setQty("");
      setPrice("");
      setWalkIn("");
      setCust(null);
      setFind("");
    });
  };

  const total = num(qty) * unitPrice || 0;
  const canPrice = !eggs || isAdmin;
  return (
    <>
      <PageTitle eyebrow="Layers · egg sale" title="Sell eggs" />
      <DayChips today={today} value={day} onChange={setDay} />
      {day !== today ? <Notice tone="warn">{`Recording for ${dayName(day, today)}, not today.`}</Notice> : null}

      <Card>
        <Segments
          label="What's being sold"
          value={product}
          onChange={(p) => {
            setProduct(p);
            setPrice("");
          }}
          options={[
            { value: EGGS, label: "Eggs" },
            { value: CRACKED, label: "Cracked eggs" },
          ]}
        />
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md, paddingHorizontal: space.xs }}>
          <Text style={{ fontSize: font.label, color: color.body, flexShrink: 1 }}>{eggs ? "Crates in store" : "Crates of cracked eggs in store"}</Text>
          <Text style={{ fontSize: font.label, fontWeight: "600", color: color.ink, fontVariant: ["tabular-nums"] }}>{fmtK(inStore)}</Text>
        </View>
      </Card>

      <Card>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md }}>
          <Text style={{ fontSize: font.body, fontWeight: "600", color: color.ink }}>{who === "walkIn" ? "Walk-in buyer" : "Buyer"}</Text>
          {walkInsOn ? (
            <Pressable accessibilityRole="button" hitSlop={10} onPress={() => setWho(who === "walkIn" ? "buyer" : "walkIn")}>
              <Text style={{ fontSize: font.label, fontWeight: "500", color: color.brand }}>{who === "walkIn" ? "Registered buyer instead" : "Walk-in instead"}</Text>
            </Pressable>
          ) : null}
        </View>
        {who === "walkIn" ? (
          <Field label="Walk-in buyer's name" kind="text" value={walkIn} onChange={setWalkIn} />
        ) : buyers.length === 0 ? (
          <Text style={{ fontSize: font.label, color: color.body, lineHeight: 20 }}>No registered buyers yet. Add them on the website (Customers).</Text>
        ) : (
          <>
            {buyers.length > SHOWN ? <Field label="Find a buyer" kind="text" value={find} onChange={setFind} placeholder="Type a name" /> : null}
            <View accessibilityRole="radiogroup" accessibilityLabel="Buyer">
              {matches.slice(0, SHOWN).map((c, i) => {
                const on = c.id === cust;
                const owed = owes(c.id);
                const sub = [owed > 0 ? `Owes ${fmtN(owed)}` : null, c.price ? `usual price ${fmtN(c.price)}` : null, !owed && !c.price && c.phone ? c.phone : null].filter(Boolean).join(" · ");
                return (
                  <Pressable
                    key={c.id}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: on }}
                    accessibilityLabel={c.name}
                    onPress={() => setCust(c.id)}
                    style={({ pressed }) => ({ flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderTopColor: color.line, opacity: pressed ? 0.7 : 1 })}>
                    <Radio on={on} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text style={{ fontSize: font.label + 1, fontWeight: "500", color: color.ink }}>{c.name}</Text>
                      {sub ? <Text style={{ fontSize: font.small - 1, color: color.muted }}>{sub}</Text> : null}
                    </View>
                  </Pressable>
                );
              })}
              {matches.length === 0 ? <Text style={{ paddingVertical: space.md, fontSize: font.label, color: color.muted }}>No buyer by that name.</Text> : null}
            </View>
            {matches.length > SHOWN ? <Text style={{ fontSize: font.small, color: color.muted }}>{`${matches.length - SHOWN} more — type a name to find them.`}</Text> : null}
            {buyer && !matches.slice(0, SHOWN).includes(buyer) ? <Text style={{ fontSize: font.small, color: color.brand, fontWeight: "500" }}>{`Chosen: ${buyer.name}`}</Text> : null}
          </>
        )}
      </Card>

      <Card>
        <Across>
          <Stepper label="Crates" value={qty} onChange={setQty} />
          {canPrice ? (
            <NumberBox label="Price per crate (₦)" value={price} onChange={setPrice} placeholder={eggs && unitPrice ? String(buyer?.price ?? S.cratePrice) : "0"} />
          ) : (
            <View style={{ gap: 6, flex: 1, minWidth: 90 }}>
              <Text style={{ fontSize: 12, color: color.muted }} numberOfLines={1}>
                Price per crate (₦)
              </Text>
              <View style={{ minHeight: 56, borderRadius: radius.sm, backgroundColor: color.sunken, alignItems: "center", justifyContent: "center", paddingHorizontal: space.sm }}>
                <Text style={{ fontSize: 20, fontWeight: "600", color: unitPrice ? color.ink : color.faint, fontVariant: ["tabular-nums"] }}>{unitPrice ? fmtK(unitPrice) : "—"}</Text>
              </View>
            </View>
          )}
        </Across>
        {eggs && isAdmin ? <Text style={{ fontSize: font.small - 1, color: color.muted }}>Leave the price empty to sell at the crate price.</Text> : null}
      </Card>

      <Totals
        left={
          <Text style={{ fontSize: font.small, lineHeight: 18, color: color.body }}>
            <B>{fmtK(num(qty) || 0)}</B>
            {` ${num(qty) === 1 ? "crate" : "crates"} × ${unitPrice ? fmtN(unitPrice) : "—"}`}
          </Text>
        }
        right={fmtN(total)}
      />
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
      <Button label={total > 0 ? `Record sale · ${fmtN(total)}` : "Record sale"} onPress={save} busy={busy} />
    </>
  );
}
