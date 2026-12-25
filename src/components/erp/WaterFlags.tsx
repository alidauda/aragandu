import type { waterIssues } from "@/lib/erp/fish";

/** What a water reading flags, as small tags that wrap on a narrow screen. Nothing when the water is fine. */
export function WaterFlags({ issues }: { issues: ReturnType<typeof waterIssues> }) {
  if (!issues.length) return null;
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
