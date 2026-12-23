import { Link } from "expo-router";
import { Pressable, View } from "react-native";

import { fmtN } from "@farm/erp/derive";
import type { ErpData } from "@farm/erp/types";

import { Card } from "@/components/card";
import { Bar, Chevron, PageTitle } from "@/components/kit";
import { Text } from "@/components/text";
import { farmMonth, fmtMoney, monthName, owedList } from "@/farm/money";
import { color, font, panel, space } from "@/theme";

const COST_TINTS = ["#b8610f", "#d9925a", "#e8b78f", "#f2d3b8", "#f7e6d6"];

/** The month's money: sales against costs, where each came from and went, and what's still owed. */
export function Money({ S }: { S: ErpData }) {
  const m = farmMonth(S, S.today.slice(0, 7));
  if (!m) {
    return (
      <>
        <PageTitle title="Money" />
        <Card>
          <Text style={{ color: color.body, lineHeight: 22 }}>The farm's books aren't part of your access. An admin can change that on the website (Team).</Text>
        </Card>
      </>
    );
  }
  const owed = owedList(S);
  const top = Math.max(m.sales, m.costs, 1);
  const costTotal = m.costsBy.reduce((a, c) => a + c.amount, 0) || 1;
  const shown = m.costsBy.slice(0, 4);
  const rest = m.costsBy.slice(4).reduce((a, c) => a + c.amount, 0);
  const costs = rest ? [...shown, { label: "Everything else", amount: rest }] : shown;
  return (
    <>
      <PageTitle title="Money" sub={`${monthName(m.month)} so far: where it came from and where it went`} />

      <Card style={{ gap: 14 }}>
        <View style={{ gap: 10 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ fontSize: font.label, color: color.body }}>Sales</Text>
            <Text style={{ fontSize: font.body, fontWeight: "600" }}>{fmtN(m.sales)}</Text>
          </View>
          <Bar pct={(100 * m.sales) / top} height={8} />
          <View style={{ flexDirection: "row", justifyContent: "space-between", paddingTop: 4 }}>
            <Text style={{ fontSize: font.label, color: color.body }}>Costs</Text>
            <Text style={{ fontSize: font.body, fontWeight: "600" }}>{fmtN(m.costs)}</Text>
          </View>
          <Bar pct={(100 * m.costs) / top} tint={color.chart2} height={8} />
        </View>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingTop: 12, borderTopWidth: 1, borderTopColor: color.line }}>
          <Text style={{ fontSize: font.body, fontWeight: "500" }}>{m.net < 0 ? "Loss" : "Profit"}</Text>
          <Text style={{ fontSize: 22, fontWeight: "600", letterSpacing: -0.4, color: m.net < 0 ? color.bad : color.brand }}>{fmtMoney(m.net)}</Text>
        </View>
      </Card>

      {m.salesBy.length ? (
        <Card style={{ gap: 12 }}>
          <Text style={{ fontSize: font.body, fontWeight: "600" }}>Where sales came from</Text>
          {m.salesBy.map((s) => (
            <View key={s.label} style={{ gap: 5 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                <Text style={{ fontSize: font.small }}>{s.label}</Text>
                <Text style={{ fontSize: font.small, fontWeight: "500" }}>
                  {fmtN(s.amount)}
                  <Text style={{ fontSize: font.small, color: color.muted }}>{` · ${Math.round((100 * s.amount) / (m.sales || 1))}%`}</Text>
                </Text>
              </View>
              <Bar pct={(100 * s.amount) / (m.sales || 1)} />
            </View>
          ))}
        </Card>
      ) : null}

      {costs.length ? (
        <Card style={{ gap: 14 }}>
          <Text style={{ fontSize: font.body, fontWeight: "600" }}>Where costs went</Text>
          <View style={{ flexDirection: "row", height: 14, gap: 2, borderRadius: 6, overflow: "hidden" }}>
            {costs.map((c, i) => (
              <View key={c.label} style={{ flex: c.amount / costTotal, backgroundColor: COST_TINTS[i] }} />
            ))}
          </View>
          <View style={{ gap: 9 }}>
            {costs.map((c, i) => (
              <View key={c.label} style={{ flexDirection: "row", alignItems: "center", gap: space.sm }}>
                <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: COST_TINTS[i] }} />
                <Text style={{ flex: 1, fontSize: font.small }}>{c.label}</Text>
                <Text style={{ fontSize: font.small, fontWeight: "500" }}>{fmtN(c.amount)}</Text>
              </View>
            ))}
          </View>
        </Card>
      ) : null}

      <Link href="/owed" asChild>
        <Pressable accessibilityRole="link" style={{ ...panel, flexDirection: "row", alignItems: "center", gap: space.md, padding: space.lg }}>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={{ fontSize: font.label + 1, fontWeight: "500" }}>Owed to the farm</Text>
            <Text style={{ fontSize: font.small, color: owed.onHold ? color.warn : color.muted }}>{`${fmtN(owed.total)} from ${owed.rows.length} ${owed.rows.length === 1 ? "buyer" : "buyers"}${owed.onHold ? ` · ${owed.onHold} on debt hold` : ""}`}</Text>
          </View>
          <Chevron />
        </Pressable>
      </Link>
      <Text style={{ fontSize: 12, color: color.muted, textAlign: "center", lineHeight: 17 }}>Worked out as the website's Finance page does. Feed is costed at what it cost the farm.</Text>
    </>
  );
}
