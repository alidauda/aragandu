import { View } from "react-native";

import { canSee } from "@farm/access";
import { fmtN } from "@farm/erp/derive";
import type { ErpData } from "@farm/erp/types";

import { Card } from "@/components/card";
import { List, PageTitle, Pill, Row } from "@/components/kit";
import { Text } from "@/components/text";
import { owedList } from "@/farm/money";
import { color, font } from "@/theme";

const BAND_TINTS = [color.brand, color.warn, color.bad];

const initials = (name: string) =>
  name
    .replace(/\(.*\)/, "")
    .split(/\s+/)
    .filter((w) => /^[A-Za-z]/.test(w))
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

/** Everyone who owes the farm, the biggest first, with how long and whether they're on hold. */
export function Owed({ S }: { S: ErpData }) {
  if (!canSee(S.viewer.grants, "money")) {
    return (
      <>
        <PageTitle title="Owed to the farm" />
        <Card>
          <Text style={{ color: color.body, lineHeight: 22 }}>Buyers' balances aren't part of your access.</Text>
        </Card>
      </>
    );
  }
  const o = owedList(S);
  const total = o.bands.reduce((a, b) => a + b.amount, 0) || 1;
  return (
    <>
      <PageTitle title="Owed to the farm" sub="Every buyer with an unpaid balance" />
      <Card style={{ gap: 14 }}>
        <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
          <Text style={{ fontSize: 32, lineHeight: 38, fontWeight: "600", letterSpacing: -1 }}>{fmtN(o.total)}</Text>
          <Text style={{ fontSize: font.small, color: color.muted }}>{`${o.rows.length} ${o.rows.length === 1 ? "buyer" : "buyers"}`}</Text>
        </View>
        {o.total > 0 ? (
          <>
            <View style={{ flexDirection: "row", height: 10, gap: 2, borderRadius: 5, overflow: "hidden" }}>
              {o.bands.map((b, i) => (b.amount ? <View key={b.label} style={{ flex: b.amount / total, backgroundColor: BAND_TINTS[i] }} /> : null))}
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 6 }}>
              {o.bands.map((b, i) => (
                <View key={b.label} style={{ gap: 2 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                    <View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: BAND_TINTS[i] }} />
                    <Text style={{ fontSize: 12, color: color.body }}>{b.label}</Text>
                  </View>
                  <Text style={{ fontSize: font.label, fontWeight: "600", paddingLeft: 12, color: i === 2 && b.amount ? color.bad : color.ink }}>{fmtN(b.amount)}</Text>
                </View>
              ))}
            </View>
          </>
        ) : (
          <Text style={{ color: color.good, fontWeight: "500" }}>Nobody owes the farm anything.</Text>
        )}
      </Card>
      {o.rows.length ? (
        <List>
          {o.rows.map((r) => (
            <Row
              key={`${r.cust ?? r.name}`}
              title={r.name}
              sub={`${r.days} ${r.days === 1 ? "day" : "days"} · ${r.invoices} ${r.invoices === 1 ? "invoice" : "invoices"}`}
              subTone={r.days >= 60 ? "bad" : undefined}
              lead={
                <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: r.onHold ? color.badSoft : color.brandSoft }}>
                  <Text style={{ fontSize: font.small, fontWeight: "600", color: r.onHold ? color.bad : color.brand }}>{initials(r.name) || "?"}</Text>
                </View>
              }
              trail={
                <View style={{ alignItems: "flex-end", gap: 3 }}>
                  <Text style={{ fontSize: font.label, fontWeight: "600" }}>{fmtN(r.owed)}</Text>
                  {r.onHold ? <Pill tone="bad">On hold</Pill> : null}
                </View>
              }
            />
          ))}
        </List>
      ) : null}
    </>
  );
}
