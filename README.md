# LightLog

LightLog keeps a record of how many hours of electricity a home got. You tap when the light goes on or off, even with no network. It turns those taps into on, off and unknown time for each day in Lagos time, and you can see which reports are behind every number.

![The street simulation: five homes, the real supply and what LightLog worked out from their reports](portfolio/screenshot.png)

It records what people reported. It is not a meter reading, and **it does not prove that anyone qualifies for compensation or a refund.**

The public demo is a static build of the same components and engine. It has no server: your reports stay in your browser, and the "Street simulation" runs entirely on the page.

## Run it

You need Node 24 or newer.

```bash
npm install
npm test               # engine, API (on PGlite), outbox and simulation tests
npm run typecheck
npm run demo           # the static demo on http://localhost:4190
npm run demo:build     # static files in demo/dist
npm run build          # the Next.js app
```

For the full app with a database:

```bash
DATABASE_URL=postgres://... npm run migrate   # creates the table, safe to repeat
DATABASE_URL=postgres://... npm run dev       # http://localhost:3000
```

**I could not run those two here**, because this machine has no PostgreSQL server. I did run `npm run build` and `npx next start -p 4191` with no database. Reports were saved on the phone and marked as waiting, and the API answered 503 as it should. CI runs the API tests against a real PostgreSQL server.

## How the code works

### Follow one tap

1. You tap "Light is off". [components/useLocalLog.ts](components/useLocalLog.ts) makes a report with a random ID, this phone's device ID and the time, and saves it with [lib/store.ts](lib/store.ts). The screen updates only after IndexedDB says the save is complete.
2. The report has `receivedAt: null`. That is the outbox: there is no separate queue.
3. [app/page.tsx](app/page.tsx) calls [lib/sync.ts](lib/sync.ts) straight away, every minute, and when the browser comes back online. It posts up to 200 waiting reports with `sentAt`, the phone's clock at the moment of sending.
4. [app/api/observations/route.ts](app/api/observations/route.ts) hands over to [lib/api.ts](lib/api.ts). It checks the household key and every field, then inserts the batch in one statement. A repeat hits the primary key and is skipped.
5. Sync then fetches the household's reports and saves them over the local copies. Only now does the report have a `receivedAt`, so only now is it "sent".
6. [components/LightLog.tsx](components/LightLog.tsx) passes all the reports to the engine in [engine/supply.ts](engine/supply.ts), splits the result into Lagos days with [engine/lagos.ts](engine/lagos.ts), and draws it with [components/Timeline.tsx](components/Timeline.tsx). Choose any piece of the timeline and [components/Why.tsx](components/Why.tsx) lists the reports for it, the reports against it, and how late each one arrived.

### Folder map

| Folder | What is in it |
| --- | --- |
| [engine/](engine) | The pure part: reports in, intervals, days and CSV out. No clock, no database, no browser. |
| [lib/](lib) | The API logic, database, schema, IndexedDB store, sync, and the pretend street for the demo. |
| [app/](app) | The Next.js page, the API route, and the app manifest. |
| [components/](components) | The screens. The Next.js app and the demo both use them. |
| [public/sw.js](public/sw.js) | The service worker that lets the page open with no network. |
| [demo/](demo) | A Vite build of the same components, with no server. |
| [tests/](tests) | Engine, API, outbox and simulation tests. |

### The hardest parts

**Votes, not the last word.** From [engine/supply.ts](engine/supply.ts). At each report, every device whose latest report is within 15 minutes of it gets a vote. A tie is unknown:

```ts
    const next = used[i + 1]?.at ?? Infinity;
    const believedUntil = Math.min(next, at + rules.holdMs);
    const voters = [...latest.values()].filter((v) => v.at >= at - rules.windowMs);
    add(at, believedUntil, vote(voters));
    add(believedUntil, next, noReport);
```

A report is believed for 12 hours (`holdMs`). After that the time is unknown until the next report. One phone on its own means one vote, so it decides straight away.

**Confidence.** A simple rule: the share of voters that agree, times how many devices back the result. One device gives at most 60%, two give 80%, three or more give 100%. So four homes saying "on" against one false "off" score 80%. Unknown time always scores 0. A day's score is the average over its known time.

**Wrong clocks.** Phones can be set hours wrong. Each batch carries `sentAt` from the phone and gets `receivedAt` from the server. If they differ by more than two minutes, the difference is added to the report's time:

```ts
export function clockError(o: Observation): number {
  if (o.sentAt === null || o.receivedAt === null) return 0;
  const error = o.receivedAt - o.sentAt;
  return Math.abs(error) > CLOCK_TOLERANCE ? error : 0;
}
```

A report that still comes out in the future is kept but not counted. Duplicates, an old ID reused with different details, and a device saying on and off at the same moment are also kept and not counted. The "Why this result?" panel and the CSV export both say why.

### Offline

The service worker answers from the network when it can and from its cache when it can't. It only sees requests made after it starts, which misses the first visit. So the page also saves its own files into the cache the first time it loads.

### No accounts

Each phone makes a random 64-character household key. The server stores only its SHA-256 hash. Anyone with the key can read and add to that log, which is how a second phone joins. It's simple, but a leaked key can't be cancelled yet.

## Why I chose these tools

| Tool | What it does here | Why I chose it | What I gave up | Alternative |
| --- | --- | --- | --- | --- |
| TypeScript | Everything | The same engine runs in the API's tests, the app and the static demo, with one set of types for reports. | A type-check step. | Python for the API, but then the engine would be written twice. |
| Next.js | The page and the API route | One project serves both, and the page builds to static files plus one dynamic route. | A big framework for one page and one route. Its build also rewrote my tsconfig. | Vite plus a small Node server |
| PostgreSQL with `pg` | Stores reports | A primary key makes repeats harmless, and a trigger refuses edits. One `INSERT ... SELECT FROM jsonb_to_recordset` saves a whole batch. | A server to run. | SQLite |
| IndexedDB | The phone's copy and outbox | It survives reloads and works offline. Saves are confirmed only when the transaction completes. | Its API is awkward, so `lib/store.ts` wraps it in about 50 lines. | localStorage, which is small and has no transactions |
| React | The screens | The same components run in Next.js and in the Vite demo. | Page weight, about 75 KB gzipped for the demo. | Plain DOM code |
| Vite | The static demo | Relative paths with one setting, and a quick build. | A second build tool next to Next.js. | Next.js static export, which would need the API route removed |
| Vitest | Tests | Runs TypeScript with no setup. | Nothing I missed. | Node's test runner |
| PGlite | PostgreSQL in the tests | The real SQL, conflict handling and trigger run with no database installed. | It doesn't test the `pg` driver or the network. CI does that. | Docker, which I couldn't run here |
| fake-indexeddb | IndexedDB in the tests | The outbox can be tested without a browser. | It isn't a real browser's IndexedDB. | Browser tests only |

## Mistakes I made

These are from [BUILD_LOG.md](BUILD_LOG.md).

- **A batch with `null` in it crashed the API.** My first API test sent a valid report followed by `null` and got a TypeError, not a 400. The check read `o.state` before checking that `o` was there. In the app the route would have said "the database is not available", which is the wrong clue.
- **Demo homes could cancel themselves out.** I found this while reading the simulation before it first ran. A home checks in at the top of a minute. Cutting the power in that same minute would make it say on and off at the same moment, and the engine ignores that. Button presses now happen a second later.
- **A test failed only because the laptop was busy.** The 500-random-logs test took 8.9 seconds against a 5-second limit while other builds were running. I gave it 60 seconds.

## Tests

`npm test` runs 41 tests on my machine.

- **Engine (26):** reports lasting until the next one, the 12-hour limit, unknown before the first report, late reports changing past hours, 200 shuffled arrival orders giving the same answer, duplicates, reused IDs, a false report outvoted 4 to 1, ties, clocks hours fast and slow, future reports, midnight in Lagos, a report at exactly midnight, CSV output. Then 500 random logs check that intervals touch with no gaps or overlaps and every day adds up to 24 hours.
- **API (8), against PostgreSQL in PGlite:** saving and reading back to the millisecond, the same batch twice, half-new batches, five copies at once, a reused ID, households kept apart, bad input and oversized bodies, and the trigger refusing edits.
- **Phone (7):** the outbox with no network, a lost answer, other phones' reports, 450 waiting reports, and the demo street.

**Only in CI:** the 8 API tests again, against a PostgreSQL 17 server through `pg`. The GitHub Actions file is [.github/workflows/ci.yml](.github/workflows/ci.yml).

By hand in Chrome: the demo at 375px and 1440px, and the built Next.js app going offline and reloading.

**Not tested:** the Next.js route with a real database on this machine, a real phone, Safari's storage limits, installing the PWA, a screen reader, and load.

## Limits and what's next

- The rules are simple and fixed: 12 hours, 15 minutes, 60/80/100. I chose them; they aren't measured from real homes.
- Two phones in one home that disagree become unknown until one reports again.
- A household key can't be cancelled, and the API has no rate limit.
- The API returns 503 before it checks the key when there is no database.
- The engine reruns over everything in the window, which is fine for one home's 60 days. A whole street over years would need saving the results.
- Next: try it with a few homes, add key cancelling and rate limits, and show waiting reports on the timeline.
