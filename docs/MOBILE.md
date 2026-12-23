# The staff phone app

A phone app for the people who record on the farm: the hall attendant, the
egg sorter, the sales person at the gate. It lives in `mobile/` and uses this
website as its backend — the same logins, roles, rules and Activity log.

## What it does

Four tabs along the bottom:

| Tab | What's on it |
| --- | --- |
| Home | The day at a glance: % production and eggs today against yesterday, what needs attention (records not in yet, feed running low, eggs waiting to be sorted, more birds lost than usual), quick buttons to each record, the week's eggs as a chart, and each Broilers and Brooding batch with its age, weight and birds still alive |
| Record | Everything the person can record, with today's daily records marked entered or not |
| Trends | Charts for 7, 14 or 30 days — eggs, % production, birds lost and feed for Layers; growth, birds lost and feed for Broilers and Brooding. Press a bar or a point to read that day |
| Me | Who's signed in, their roles, the connection, entries waiting to send, sign out |

### The executive overview

Someone given the **Executive** job on the Team page sees the whole farm and changes nothing. It's made for a phone, a tablet or an iPad:

- **Home** leads with the month's profit (sales and costs, six months of profit as a line), then what's owed to the farm, how many of today's records are in, what's worth knowing, and each division's profit adding up to the whole farm. On a tablet the last two sit side by side.
- **Money** (tap the profit): sales against costs, where sales came from, where costs went, and what's collected. Worked out as the website's Finance page does (`mobile/src/farm/money.ts`).
- **Owed to the farm**: every buyer with a balance, the biggest first, how long it's been, and who is on debt hold; the total split into under 30, 30–60 and over 60 days.
- **A division** (tap one): Layers flocks and their laying rate, Broilers and Brooding batches, Fish ponds, the Ruminant herd, with the division's profit.
- **Trends** adds a Money view: profit each of the last six months, then sales and payments received, day by day.
- There is no Record tab, and the website refuses any entry from them.
- Any part can still be hidden from one executive on the Team page (Finance or Payments, say) under "What they will see".

The owner and farm managers get the eggs headline, their shortcuts and Record tab, and the same money and divisions under "Across the farm".

What can be recorded:

| Screen | Who sees it | What it records |
| --- | --- | --- |
| Layers daily entry | Layers staff | Crates, pieces, rejects, feed and its type, water, mortality and culls — one card per flock in each house, with the day before's figures as a guide |
| Sort eggs | Layers staff | Good crates into the store, and what cracked on the way |
| Record an egg sale | Whoever sells eggs | Crates or cracked eggs, to a registered buyer, or a walk-in when walk-ins are switched on (website: Settings → Walk-in buyers) |
| Add a receipt | Whoever sells | A photo of a buyer's payment receipt, attached to their unpaid sale for an admin to check |
| Broilers daily entry | Broilers staff | Feed and its type, water, mortality, culls and sample weights — one card per batch |
| Brooding daily entry | Brooding staff | The same, for brooding batches |
| Fish daily entry | Fish staff | Feed (kg) and deaths for each stocking, and a water check (temperature, pH, oxygen, ammonia) for each pond |

A page set to **View only** or **Hidden** for someone on the Team page is the
same in the app: the entry isn't offered, and the website refuses it anyway.

Everything else — reports, finance, payments, the team, corrections — stays
on the website.

## Working without signal

Every entry is kept on the phone first, then sent.

- With signal it's sent at once and the page says **saved ✓**.
- Without, the page says it's **kept on this phone**. It's sent by itself when
  signal returns, when the app is opened, or with **Send now**; entries go in
  the order they were made.
- An entry carries the day it was made for, so one entered on Tuesday and sent
  on Wednesday is still Tuesday's.
- Each entry has its own key. If the signal drops halfway and the phone sends
  it again, the website saves it once.
- If the website refuses an entry when it arrives (not enough feed in store,
  say), it shows on **Waiting to send** with the reason, to try again or remove.
- Figures on the phone are the last ones loaded; the banner says how old they
  are. Checks that depend on them (feed on hand, crates in store) are left to
  the website while there's no signal.

A receipt is the one thing that needs signal: the photo is uploaded there and
then, not kept to send later.

Staff can record up to 7 days back, as on the website, so an entry kept on a
phone for longer than that is refused when it arrives.

## How it's built

- `mobile/` is an Expo app (Expo Router, TypeScript). Its figures and role
  checks are the website's own files, imported from `src/lib` (`@farm/...`),
  so the two can't disagree.
- The website's endpoints for it are under `src/app/api/mobile`:
  - `sign-in` — email and password for a token (Better Auth's bearer plugin).
    Staff only.
  - `data` — everything the person may see, cut by role as the pages are.
  - `act` — one entry: the website's own action of that name, run once per key
    (`mobile_writes`).
  - `proofs` — a receipt's photo: the website's own upload, by token.
  - `sign-out`.
- Charts are drawn in the app (`mobile/src/components/charts.tsx`) from the same records the website's pages use (`mobile/src/farm/series.ts`).
- The look follows the Paper file "Argandu Farms — Redesign": white panels on a grey shell, Inter, the farm's teal with its yellow for one bright moment. The pieces are in `mobile/src/theme.ts`, `mobile/src/components/kit.tsx` (titles, lists and rows, pills, steppers, status circles, bars) and `mobile/src/components/sticker.tsx` (the drawn sticker icons: egg, crate, price tag, receipt, chick, brooding, fish, pond, cow, feed).
- The token is kept in the phone's keychain; the figures and waiting entries
  in the app's own storage.

To let the app make another kind of entry: add the action to `ACTIONS` in
`src/app/api/mobile/act/route.ts`, its name to `EntryName` in
`mobile/src/farm/store.ts`, and a screen that calls `send(...)`.

## Running and building

See `mobile/README.md`. To try it against a test copy of the site, set
`EXPO_PUBLIC_API_URL` (the browser build needs the site running in
development, which is the only time it answers another address).

## Not in the app yet

- Ruminants (weights, treatments), feed requests, hens and manure sales.
- Editing or deleting an entry — that's done on the website.
