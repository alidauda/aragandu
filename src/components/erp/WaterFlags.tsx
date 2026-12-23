import type { waterIssues } from "@/lib/erp/fish";

/** What a water reading says, as small tags that wrap on a narrow screen. */
export function WaterFlags({ issues, fine = true }: { issues: ReturnType<typeof waterIssues>; fine?: boolean }) {
  if (!issues.length) {
    return fine ? <span className="rounded-full bg-[#e4f0ef] px-2.5 py-1 text-[12px] font-semibold text-[#044a4b]">fine</span> : null;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {issues.map((i) => (
        <span
          key={i.text}
          className="rounded-[10px] px-2.5 py-1 text-[12px] font-semibold leading-snug"
          style={{ background: i.tone === "bad" ? "#fde8ec" : "#fcf2de", color: i.tone === "bad" ? "#b3473a" : "#7a5410" }}
        >
          {i.text}
        </span>
      ))}
    </div>
  );
}
