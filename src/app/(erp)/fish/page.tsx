"use client";

import Link from "next/link";

import { fmtKg } from "@/lib/erp/broilers";
import { addDays, fmtD, fmtK } from "@/lib/erp/derive";
import { fishFeedPosition, fishSpeciesOf, fishStats, fmtG, latestWater, waterIssues } from "@/lib/erp/fish";
import { useErp } from "@/lib/erp/store";
import { WaterFlags } from "@/components/erp/WaterFlags";
import { Card, CardTitle, Kpi, Note, PageHeader, Table, Td, Th, THead, TRow, usePaged } from "@/components/erp/ui";

/** Fish at a glance: fish in the ponds, their weight, feed and water. */
export default function FishOverview() {
  const S = useErp();
  const stats = fishStats(S, S.today).filter((b) => b.status === "active");
  const paged = usePaged(stats);
  const pondPage = usePaged(S.fishPonds);
  const feed = fishFeedPosition(S, S.today);
  const weekAgo = addDays(S.today, -6);
  const diedWeek = S.fishDaily.filter((r) => r.date >= weekAgo).reduce((a, r) => a + r.died, 0);
  const alive = stats.reduce((a, b) => a + b.alive, 0);
  const biomass = stats.reduce((a, b) => a + b.biomassKg, 0);
  const month = S.today.slice(0, 7);
  const soldMonth = S.fishSales.filter((x) => x.date.slice(0, 7) === month).reduce((a, x) => a + x.kg, 0);

  return (
    <>
      <PageHeader
        eyebrow="Fish"
        title="Overview"
        sub="Fish in the ponds, their weight, feed and water"
        action={
          <Link href="/fish/daily" className="font-sub rounded-[10px] bg-[#055a5b] px-5 py-2.5 text-[14px] text-white hover:bg-[#044647]">
            Daily entry
          </Link>
        }
      />

      <div className="stagger mb-4 grid grid-cols-2 gap-3.5 lg:grid-cols-4">
        <Kpi label="Fish in the ponds" value={fmtK(alive)} sub={`${stats.length} ${stats.length === 1 ? "stocking" : "stockings"} growing`} color="#055a5b" />
        <Kpi label="Weight in the ponds" value={fmtKg(biomass, 0)} sub="from the last samples" />
        <Kpi
          label="Feed on hand"
          value={fmtKg(Math.max(0, feed.stockKg), 0)}
          sub={feed.daysCover ? `about ${feed.daysCover} days` : "no recent feeding"}
          color={feed.stockKg < 0 || (feed.daysCover > 0 && feed.daysCover < 7) ? "#c7402f" : undefined}
        />
        <Kpi label="Died this week" value={fmtK(diedWeek)} sub={`${fmtKg(soldMonth, 0)} sold this month`} color={diedWeek ? "#c7402f" : undefined} />
      </div>

      <Card className="overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Stockings growing</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={paged.pager}>
            <THead>
              <Th>Stocking</Th>
              <Th>Pond</Th>
              <Th right>Days in</Th>
              <Th right>Fish</Th>
              <Th right>Survival</Th>
              <Th right>Average weight</Th>
              <Th right>Weight in pond</Th>
              <Th right>Growth a day</Th>
              <Th right>FCR</Th>
            </THead>
            <tbody>
              {stats.length === 0 ? (
                <TRow>
                  <Td colSpan={9} className="text-[#84908f]">
                    No fish stocked yet. Add a pond and a stocking on <Link href="/fish/ponds" className="font-semibold text-[#055a5b]">Ponds &amp; stockings</Link>.
                  </Td>
                </TRow>
              ) : null}
              {paged.rows.map((b) => (
                <TRow key={b.batch}>
                  <Td>
                    <span className="font-semibold">{b.batch}</span>
                    <div className="text-[12px] text-[#84908f]">{fishSpeciesOf(b.species).label}</div>
                  </Td>
                  <Td>{b.pond ?? "—"}</Td>
                  <Td right>{b.ageDays}</Td>
                  <Td right>{fmtK(b.alive)}</Td>
                  <Td right>
                    <span style={{ color: b.survival < 85 ? "#c7402f" : undefined }}>{b.survival.toFixed(1)}%</span>
                  </Td>
                  <Td right className="font-semibold">
                    {fmtG(b.weightG)}
                    <div className="text-[12px] font-normal text-[#84908f]">{b.sampledOn ? `sampled ${fmtD(b.sampledOn)}` : "stocking weight"}</div>
                  </Td>
                  <Td right>{fmtKg(b.biomassKg, 0)}</Td>
                  <Td right>{b.growthGPerDay === null ? "—" : `${b.growthGPerDay.toFixed(1)} g`}</Td>
                  <Td right>{b.fcr === null ? "—" : b.fcr.toFixed(2)}</Td>
                </TRow>
              ))}
            </tbody>
          </Table>
        </div>
      </Card>

      <Card className="mt-4 overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Water in each pond</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={pondPage.pager}>
            <THead>
              <Th>Pond</Th>
              <Th>Last checked</Th>
              <Th right>Temp</Th>
              <Th right>pH</Th>
              <Th right>Oxygen</Th>
              <Th right>Ammonia</Th>
              <Th>Needs attention</Th>
            </THead>
            <tbody>
              {S.fishPonds.length === 0 ? (
                <TRow>
                  <Td colSpan={7} className="text-[#84908f]">
                    No ponds yet.
                  </Td>
                </TRow>
              ) : null}
              {pondPage.rows.map((p) => {
                const w = latestWater(S.fishWater, p.code);
                const issues = w ? waterIssues(w) : [];
                return (
                  <TRow key={p.code}>
                    <Td className="font-semibold">{p.code}</Td>
                    <Td>{w ? fmtD(w.date) : <span className="text-[#84908f]">never</span>}</Td>
                    <Td right>{w?.tempC !== undefined ? `${w.tempC} °C` : "—"}</Td>
                    <Td right>{w?.ph ?? "—"}</Td>
                    <Td right>{w?.oxygen !== undefined ? `${w.oxygen} mg/L` : "—"}</Td>
                    <Td right>{w?.ammonia !== undefined ? `${w.ammonia} mg/L` : "—"}</Td>
                    <Td>
                      {w ? <WaterFlags issues={issues} /> : "—"}
                    </Td>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </div>
      </Card>
      <Note>
        Average weight comes from the latest sample on Sampling; until a stocking is sampled it shows the stocking
        weight. FCR is the feed given for each kg of fish gained — lower is better (catfish around 1.0–1.5).
      </Note>
    </>
  );
}
