"use client";

import { useState } from "react";

import { useErp } from "@/lib/erp/store";
import { fmtD } from "@/lib/erp/derive";
import {
  canSee,
  DIVISION_SCOPES,
  FUNCTION_HELP,
  FUNCTION_LABEL,
  FUNCTION_ROLES,
  mayGrant,
  noRoles,
  roleLabels,
  SCOPE_LABEL,
  AREA_LABEL,
  limitableOf,
  tidyLimit,
  type DivisionScope,
  type Limit,
  type LimitArea,
  type FunctionRole,
  type Grants,
  type TeamLevel,
} from "@/lib/access";
import { Drawer, FormError, NewButton, TextField } from "@/components/erp/Drawer";
import { InviteLink } from "@/components/erp/InviteLink";
import { ResetLink, SetPassword } from "@/components/erp/ResetLink";
import { Card, CardTitle, Help, PageHeader, Table, THead, TRow, Td, Th, usePaged } from "@/components/erp/ui";
import { confirmDialog } from "@/components/Dialogs";

type Roles = Omit<Grants, "owner">;
const EMPTY: Roles = { farm: null, divisions: {}, functions: [], limit: {} };
const asRoles = (g: Grants): Roles => ({
  farm: g.farm,
  divisions: { ...g.divisions },
  functions: [...g.functions],
  limit: { ...g.limit },
});
const asGrantsOf = (r: Roles): Grants => ({ owner: false, ...r });

const LEVEL_HELP: Record<TeamLevel, string> = {
  staff: "Records the day's work. Can't correct or delete.",
  admin: "Also corrects and deletes records, records payments and manages the division's people.",
};

/** What each division's team does, for the access form. */
const DIVISION_HELP: Record<DivisionScope, string> = {
  layers: "Eggs, flocks, feed, health, egg orders and sales",
  feed: "Ingredients, production runs, feed stock and feed sales",
  broilers: "Batches, daily records, weighing, processing and sales",
  brooding: "Chicks: daily records, weighing, dispatch and sales",
  ruminants: "Goats, sheep and cattle: animals, weights, health, feed and sales",
  fish: "Fish in ponds: stockings, daily feed and deaths, water quality, sampling, health and sales",
};

/** How each part of the farm stands for someone: what their roles give, and what's been turned down. */
function partsOf(g: Grants) {
  return limitableOf(g).map(({ area, level }) => ({
    area,
    ...AREA_LABEL[area],
    /** Their roles let them make entries here (not just look). */
    canEnter: level !== "view",
    limit: g.limit?.[area] ?? null,
  }));
}

/** With these choices, would they have any page to open at all? */
const seesNothing = (g: Grants) => !canSee(g, "dashboard") && partsOf(g).every((p) => p.limit === "none");

/** Someone's menu in a line: "Sees Layers — daily records, Layers — sales (view only), Inventory". */
function seesLine(g: Grants) {
  const parts = partsOf(g);
  const hidden = parts.filter((p) => p.limit === "none").map((p) => p.name);
  const viewOnly = parts.filter((p) => p.limit === "view").map((p) => p.name);
  if (g.farm === "view") return `Sees the whole farm, view only${hidden.length ? `, except ${hidden.join(", ")}` : ""}`;
  if (g.farm) {
    return `Sees everything${hidden.length ? ` except ${hidden.join(", ")}` : ""}${viewOnly.length ? `; view only: ${viewOnly.join(", ")}` : ""}`;
  }
  const names = parts.filter((p) => p.limit !== "none").map((p) => (p.limit === "view" ? `${p.name} (view only)` : p.name));
  return names.length ? `Sees ${names.join(", ")}` : "Sees nothing yet";
}

/**
 * The access form, in plain words: tick their jobs, then go down the list of
 * what they'll see and set any part to view only or hidden. Choices the
 * viewer can't give are left out.
 */
function RolesEditor({ value, onChange: save }: { value: Roles; onChange: (r: Roles) => void }) {
  // A limit is forgotten once their jobs stop opening that part, so it can't surprise a later change.
  const onChange = (r: Roles) => save(tidyLimit(r));
  const S = useErp();
  const me = S.grants;
  // Could they give this set of roles? (The server checks the same.)
  const allowed = (r: Roles) => mayGrant(me, asGrantsOf(r));
  const withDivision = (d: DivisionScope, l: TeamLevel | null): Roles => {
    const divisions = { ...value.divisions };
    if (l) divisions[d] = l;
    else delete divisions[d];
    return { ...value, divisions };
  };
  const withFunction = (f: FunctionRole): Roles => ({
    ...value,
    functions: value.functions.includes(f) ? value.functions.filter((x) => x !== f) : [...value.functions, f],
  });

  // What these choices give, part by part; each can be turned down to view only or hidden.
  const g = asGrantsOf(value);
  const parts = partsOf(g);
  const setLimit = (a: LimitArea, l: Limit | null) => {
    const limit = { ...value.limit };
    if (l) limit[a] = l;
    else delete limit[a];
    onChange({ ...value, limit });
  };
  const tile = (on: boolean) => `rounded-xl border px-3 py-2.5 ${on ? "border-[#055a5b] bg-[#f3f8f7]" : "border-[#e8ecea]"}`;
  const box = "mt-0.5 size-4 shrink-0 accent-[#055a5b]";
  // Staff or admin, once a division (or the whole farm) is ticked.
  const levels = (name: string, current: TeamLevel, can: (l: TeamLevel) => boolean, set: (l: TeamLevel) => void) => (
    <div className="ml-[26px] mt-2 flex flex-col gap-1.5">
      {(["staff", "admin"] as const).map((l) =>
        l === current || can(l) ? (
          <label key={l} className="flex cursor-pointer items-start gap-2 text-[12.5px] text-[#5e6b66]">
            <input type="radio" name={`level-${name}`} checked={current === l} onChange={() => set(l)} className="mt-0.5 accent-[#055a5b]" />
            <span className="flex items-center gap-1">
              <span className="font-semibold text-[#111814]">{l === "admin" ? "Admin" : "Staff"}</span>
              <Help>{LEVEL_HELP[l]}</Help>
            </span>
          </label>
        ) : null
      )}
    </div>
  );
  const heading = "font-sub text-[15px] text-[#111814]";
  const hint = "text-[12.5px] text-[#5e6b66]";

  return (
    <div className="flex flex-col gap-5">
      <div>
        <div className={`mb-2 flex items-center gap-1 ${heading}`}>
          What is their job?
          <Help>Tick everything they do. They see only the pages for what you tick.</Help>
        </div>
        {value.farm || allowed({ ...value, farm: "admin" }) ? (
          <div className={`mb-2 ${tile(value.farm === "admin")}`}>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={value.farm === "admin"}
                onChange={() => onChange({ ...value, farm: value.farm === "admin" ? null : "admin" })}
                className={box}
              />
              <span className="flex items-center gap-1 font-sub text-[14px] text-[#111814]">
                Farm manager
                <Help>Runs the whole farm. Sees every page and can correct, delete, record payments and manage people.</Help>
              </span>
            </label>
          </div>
        ) : null}
        {value.farm === "view" || allowed({ ...value, farm: "view" }) ? (
          <div className={`mb-2 ${tile(value.farm === "view")}`}>
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={value.farm === "view"}
                onChange={() => onChange({ ...value, farm: value.farm === "view" ? null : "view" })}
                className={box}
              />
              <span className="flex items-center gap-1 font-sub text-[14px] text-[#111814]">
                Executive
                <Help>Sees the whole farm, money included, and changes nothing.</Help>
              </span>
            </label>
          </div>
        ) : null}
        {value.farm ? (
          <div className={hint}>
            Untick {value.farm === "view" ? "Executive" : "Farm manager"} to choose other jobs.
          </div>
        ) : (
          <>
        <div className="flex flex-col gap-2">
          {FUNCTION_ROLES.map((f) => {
            const on = value.functions.includes(f);
            if (!on && !allowed(withFunction(f))) return null;
            return (
              <div key={f} className={tile(on)}>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input type="checkbox" checked={on} onChange={() => onChange(withFunction(f))} className={box} />
                  <span className="flex items-center gap-1 font-sub text-[14px] text-[#111814]">
                    {FUNCTION_LABEL[f]}
                    <Help>{FUNCTION_HELP[f]}</Help>
                  </span>
                </label>
              </div>
            );
          })}
        </div>
        <div className={`mb-2 mt-3 ${hint}`}>Or they work in a division</div>
        <div className="grid grid-cols-2 gap-2">
          {DIVISION_SCOPES.map((d) => {
            const current = value.divisions[d] ?? null;
            if (!current && !allowed(withDivision(d, "staff"))) return null;
            return (
              <div key={d} className={`${tile(current !== null)} ${current ? "col-span-2" : ""}`}>
                <label className="flex cursor-pointer items-start gap-2.5">
                  <input
                    type="checkbox"
                    checked={current !== null}
                    onChange={() => onChange(withDivision(d, current ? null : "staff"))}
                    aria-label={`Works in ${SCOPE_LABEL[d].replace(" (chicken)", "")}`}
                    className={box}
                  />
                  <span className="flex items-center gap-1 font-sub text-[14px] text-[#111814]">
                    {SCOPE_LABEL[d].replace(" (chicken)", "")}
                    <Help>{DIVISION_HELP[d]}</Help>
                  </span>
                </label>
                {current ? levels(d, current, (l) => allowed(withDivision(d, l)), (l) => onChange(withDivision(d, l))) : null}
              </div>
            );
          })}
        </div>
          </>
        )}
      </div>

      <div>
        <div className={`mb-2 flex items-center gap-1 ${heading}`}>
          What they will see
          {parts.length ? <Help>For each part, choose whether they can make entries, only view, or not see it.</Help> : null}
        </div>
        {parts.length === 0 ? (
          <div className={hint}>Tick a job above to see their pages here.</div>
        ) : (
          <>
            <div className="rounded-xl border border-[#e8ecea] px-3 py-1">
              {canSee(g, "dashboard") ? (
                <div className="flex items-center gap-2.5 border-b border-[#f0f3f3] py-2 text-[13.5px]">
                  <span className="font-semibold text-[#111814]">Dashboard</span>
                </div>
              ) : null}
              {parts.map((p) => (
                <div key={p.area} className="flex items-center justify-between gap-3 border-b border-[#f0f3f3] py-2 text-[13.5px] last:border-0">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className={p.limit === "none" ? "text-[#8d9893] line-through" : "font-semibold text-[#111814]"}>{p.name}</span>
                    {p.pages ? <Help>{p.pages}</Help> : null}
                  </span>
                  <select
                    aria-label={`Access to ${p.name}`}
                    value={p.limit ?? ""}
                    onChange={(e) => setLimit(p.area, (e.target.value || null) as Limit | null)}
                    className={`shrink-0 rounded-lg border px-2 py-1.5 text-[12.5px] font-semibold ${
                      p.limit === "none"
                        ? "border-[#f0cfc9] bg-[#fde8ec] text-[#b3473a]"
                        : p.limit === "view" || !p.canEnter
                          ? "border-[#f0dfb8] bg-[#fdf8ec] text-[#7a5410]"
                          : "border-[#c5dcd9] bg-[#f3f8f7] text-[#044a4b]"
                    }`}
                  >
                    {/* What their roles give comes first; the rest turn it down. */}
                    <option value="">{p.canEnter ? "Can make entries" : "View only"}</option>
                    {p.canEnter ? <option value="view">View only</option> : null}
                    <option value="none">Hidden</option>
                  </select>
                </div>
              ))}
              {canSee(g, "settings") ? (
                <div className="py-2 text-[13.5px] font-semibold text-[#111814]">Activity, Email log, Settings</div>
              ) : null}
            </div>
          </>
        )}
      </div>

      {!S.viewer.owner ? (
        <div className="rounded-lg bg-[#f3f5f4] px-3 py-2 text-[12.5px] text-[#5e6b66]">
          Only the owner can make someone an admin or a farm manager.
        </div>
      ) : null}
    </div>
  );
}

function RoleBadges({ g }: { g: Grants }) {
  const labels = roleLabels(g).filter((l) => l !== "Owner");
  if (labels.length === 0) return <span className="text-[13px] text-[#8d9893]">No roles</span>;
  return (
    <span className="inline-flex items-center gap-1 text-[13px]">
      {labels.join(", ")}
      <Help>{seesLine(g)}</Help>
    </span>
  );
}

export default function Team() {
  const S = useErp();
  const me = S.grants;
  const customerName = (id: number | null) => S.customers.find((c) => c.id === id)?.name ?? "—";
  // Can they change this person? Not the owner, not yourself, only roles you could give.
  const canManage = (m: { id: string; owner: boolean; grants: Grants }) =>
    m.id !== S.viewer.id && !m.owner && mayGrant(me, m.grants);
  // Could they invite anyone at all? (Owner, farm-wide admins, division admins.)
  const canInvite = me.owner || me.farm === "admin" || Object.values(me.divisions).includes("admin");

  // ── Invite
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: "", email: "" });
  const [roles, setRoles] = useState<Roles>(EMPTY);
  const [error, setError] = useState("");
  const [path, setPath] = useState("");
  const [emailed, setEmailed] = useState(false);

  const start = () => {
    setForm({ name: "", email: "" });
    // A division admin's invite starts as staff in their division.
    const mine = (Object.keys(me.divisions) as DivisionScope[]).filter((d) => me.divisions[d] === "admin");
    setRoles(S.farmWide || mine.length === 0 ? EMPTY : { ...EMPTY, divisions: { [mine[0]]: "staff" } });
    setError("");
    setPath("");
    setOpen(true);
  };

  const submit = async () => {
    if (path) return setOpen(false);
    if (!form.name.trim()) return setError("Enter their name.");
    if (!form.email.trim()) return setError("Enter their email.");
    if (noRoles(asGrantsOf(roles))) return setError("Tick at least one job.");
    if (seesNothing(asGrantsOf(roles))) return setError("They wouldn't be able to open any page. Unhide one under “What they will see”.");
    setError("");
    const r = await S.inviteStaff({ name: form.name.trim(), email: form.email.trim(), roles });
    if (!r.ok) return setError(r.error);
    setPath(r.data.path);
    setEmailed(r.data.emailed);
  };

  // ── Edit someone's roles
  const [editing, setEditing] = useState<{ id: string; name: string; roles: Roles } | null>(null);
  const [editError, setEditError] = useState("");
  const saveRoles = async () => {
    if (!editing) return;
    if (noRoles(asGrantsOf(editing.roles))) {
      return setEditError("Tick at least one job, or remove their access instead.");
    }
    if (seesNothing(asGrantsOf(editing.roles))) {
      return setEditError("They wouldn't be able to open any page. Unhide one under “What they will see”.");
    }
    setEditError("");
    const r = await S.setUserGrants({ userId: editing.id, roles: editing.roles });
    if (!r.ok) return setEditError(r.error);
    setEditing(null);
  };

  const toggleAccess = async (userId: string, name: string, disabled: boolean) => {
    const ok = await confirmDialog(
      disabled
        ? {
            title: `Remove ${name}'s access?`,
            body: "They're signed out at once and can't sign in. Their records stay.",
            confirmLabel: "Remove access",
            danger: true,
          }
        : { title: `Restore ${name}'s access?`, confirmLabel: "Restore access" }
    );
    if (ok) void S.setUserDisabled(userId, disabled);
  };

  const staffPage = usePaged(S.staff);
  const invitePage = usePaged(S.invites);
  return (
    <>
      <PageHeader
        title="Team"
        action={canInvite ? <NewButton onClick={start}>Invite member</NewButton> : undefined}
      />

      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Invite member"
        onSubmit={() => void submit()}
        submitLabel={path ? "Done" : S.emailEnabled ? "Email invite" : "Create invite link"}
      >
        {path ? (
          <InviteLink path={path} email={form.email.trim().toLowerCase()} emailed={emailed} />
        ) : (
          <>
            <TextField label="Name" value={form.name} onChange={(v) => setForm({ ...form, name: v })} placeholder="Ada Okafor" />
            <TextField
              label="Email"
              type="email"
              value={form.email}
              onChange={(v) => setForm({ ...form, email: v })}
              placeholder="ada@argandufarms.com.ng"
            />
            <RolesEditor value={roles} onChange={setRoles} />
            <FormError message={error} />
          </>
        )}
      </Drawer>

      <Drawer
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={`${editing?.name ?? ""}'s access`}
        onSubmit={() => void saveRoles()}
        submitLabel="Save access"
      >
        {editing ? (
          <>
            <RolesEditor value={editing.roles} onChange={(r) => setEditing({ ...editing, roles: r })} />
            <FormError message={editError} />
          </>
        ) : null}
      </Drawer>

      <Card className="overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Team</CardTitle>
        </div>
        <div className="mt-2">
          <Table pager={staffPage.pager}>
            <THead>
              <Th>Name</Th>
              <Th>Email</Th>
              <Th>Access</Th>
              <Th>Since</Th>
              <Th right />
            </THead>
            <tbody>
              {staffPage.rows.map((m) => {
                const me2 = m.id === S.viewer.id;
                const manage = canManage(m);
                return (
                  <TRow key={m.id}>
                    <Td className="font-semibold">
                      <span className={m.disabled ? "text-[#8d9893] line-through" : ""}>{m.name}</span>
                      {m.owner ? (
                        <span className="ml-2 rounded-full bg-[#111814] px-2 py-0.5 text-[11px] font-semibold text-white">
                          Owner
                        </span>
                      ) : null}
                      {me2 ? <span className="ml-2 text-[12px] font-normal text-[#8d9893]">you</span> : null}
                      {m.disabled ? (
                        <span className="ml-2 text-[12px] font-normal text-[#c7264b]">access removed</span>
                      ) : null}
                    </Td>
                    <Td className="text-[#5e6b66]">{m.email}</Td>
                    <Td className="!whitespace-normal">
                      {m.owner ? <span className="text-[13px] text-[#5e6b66]">Everything</span> : <RoleBadges g={m.grants} />}
                    </Td>
                    <Td>{fmtD(m.since)}</Td>
                    <Td right className="whitespace-nowrap">
                      {manage && !m.disabled ? (
                        <button
                          onClick={() => {
                            setEditing({ id: m.id, name: m.name, roles: asRoles(m.grants) });
                            setEditError("");
                          }}
                          disabled={S.saving}
                          className="mr-1.5 rounded-lg border border-[#d7ddda] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#055a5b]"
                        >
                          Change access
                        </button>
                      ) : null}
                      {manage ? (
                        <button
                          onClick={() => toggleAccess(m.id, m.name, !m.disabled)}
                          disabled={S.saving}
                          className={`rounded-lg border bg-white px-3 py-1.5 text-[12.5px] font-semibold ${
                            m.disabled ? "border-[#d7ddda] text-[#055a5b]" : "border-[#f0cfc9] text-[#b3473a]"
                          }`}
                        >
                          {m.disabled ? "Restore access" : "Remove access"}
                        </button>
                      ) : null}
                      {manage && !m.disabled ? (
                        <div className="mt-1 flex justify-end gap-2.5">
                          <ResetLink userId={m.id} email={m.email} />
                          <SetPassword userId={m.id} email={m.email} />
                        </div>
                      ) : null}
                    </Td>
                  </TRow>
                );
              })}
            </tbody>
          </Table>
        </div>
      </Card>

      {S.invites.length ? (
      <Card className="mt-4 overflow-hidden">
        <div className="px-4 pt-3.5">
          <CardTitle>Pending invites</CardTitle>
        </div>
        <div className="mt-2">
            <Table pager={invitePage.pager}>
              <THead>
                <Th>Email</Th>
                <Th>For</Th>
                <Th>Access</Th>
                <Th>Expires</Th>
                <Th right />
              </THead>
              <tbody>
                {invitePage.rows.map((i) => (
                  <TRow key={i.id}>
                    <Td className="font-semibold">{i.email}</Td>
                    <Td className="text-[#5e6b66]">{i.role === "customer" ? customerName(i.customerId) : i.name}</Td>
                    <Td className="!whitespace-normal">
                      {i.grants ? <RoleBadges g={i.grants} /> : <span className="text-[13px]">Customer</span>}
                    </Td>
                    <Td>{fmtD(i.expires)}</Td>
                    <Td right>
                      {(i.grants ? mayGrant(me, i.grants) : S.canDo("eggsales")) ? (
                        <button
                          onClick={() => S.revokeInvite(i.id)}
                          disabled={S.saving}
                          className="rounded-lg border border-[#f0cfc9] bg-white px-3 py-1.5 text-[12.5px] font-semibold text-[#b3473a]"
                        >
                          Revoke invite
                        </button>
                      ) : null}
                    </Td>
                  </TRow>
                ))}
              </tbody>
            </Table>
        </div>
      </Card>
      ) : null}
    </>
  );
}
