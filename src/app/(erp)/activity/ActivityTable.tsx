"use client";

import { useRouter } from "next/navigation";

import { Card, PageHeader, Table, THead, TRow, Td, Th, usePaged } from "@/components/erp/ui";

type Entry = { id: number; at: string; actor: string; action: string; summary: string; details: string };

/** Logged summaries join their parts with " · "; show them as a plain list. */
const plain = (summary: string) => summary.replaceAll(" · ", ", ");

const when = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

export function ActivityTable({
  entries,
  actors,
  actor,
}: {
  entries: Entry[];
  actors: string[];
  actor: string;
}) {
  const router = useRouter();
  const paged = usePaged(entries, actor);
  return (
    <>
      <PageHeader
        title="Activity"
        help="The latest 300 changes. A deleted record's details keep a copy of what was removed."
        action={
          <select
            value={actor}
            onChange={(e) =>
              router.push(e.target.value ? `/activity?who=${encodeURIComponent(e.target.value)}` : "/activity")
            }
            className="rounded-lg border border-[#d7ddda] bg-white px-3 py-1.5 text-[13px]"
          >
            <option value="">Everyone</option>
            {actors.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>
        }
      />
      <Card className="overflow-hidden">
        <Table pager={paged.pager}>
          <THead>
            <Th>When</Th>
            <Th>Who</Th>
            <Th>What</Th>
            <Th>Details</Th>
          </THead>
          <tbody>
            {entries.length === 0 ? (
              <TRow>
                <Td colSpan={4} className="text-[#8d9893]">
                  Nothing recorded yet.
                </Td>
              </TRow>
            ) : null}
            {paged.rows.map((e) => (
              <TRow key={e.id}>
                <Td className="whitespace-nowrap text-[#5e6b66]">{when(e.at)}</Td>
                <Td className="font-semibold">{e.actor}</Td>
                <Td>{e.action}</Td>
                <Td className="!whitespace-normal text-[12.5px] text-[#5e6b66]">
                  {e.details ? (
                    <details>
                      <summary className="cursor-pointer">{plain(e.summary) || "Details"}</summary>
                      <pre className="mt-1 max-w-[520px] overflow-x-auto whitespace-pre-wrap rounded bg-[#f3f5f4] p-2 text-[11.5px]">
                        {e.details}
                      </pre>
                    </details>
                  ) : (
                    plain(e.summary)
                  )}
                </Td>
              </TRow>
            ))}
          </tbody>
        </Table>
      </Card>
    </>
  );
}
