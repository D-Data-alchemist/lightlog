/** Sends what is waiting, then fetches what the household has. Safe to run at any time. */
import type { Observation } from "../engine/supply.ts";
import { allObservations, saveObservations } from "./store.ts";

const URL = "/api/observations";
const BATCH = 200;

export async function sync(homeKey: string, fetcher: typeof fetch = fetch): Promise<void> {
  const headers = { authorization: `Bearer ${homeKey}`, "content-type": "application/json" };
  const waiting = (await allObservations()).filter((o) => o.receivedAt === null);

  for (let i = 0; i < waiting.length; i += BATCH) {
    const observations = waiting
      .slice(i, i + BATCH)
      .map(({ id, deviceId, state, observedAt }) => ({ id, deviceId, state, observedAt }));
    const response = await fetcher(URL, {
      method: "POST",
      headers,
      body: JSON.stringify({ sentAt: Date.now(), observations }),
    });
    if (!response.ok) throw new Error(`The server answered ${response.status}`);
  }

  // Nothing is marked as sent until the server lists it. If this part fails,
  // the same reports go again next time and the server ignores the repeats.
  const response = await fetcher(URL, { headers, cache: "no-store" });
  if (!response.ok) throw new Error(`The server answered ${response.status}`);
  const { observations } = (await response.json()) as { observations: Observation[] };
  await saveObservations(observations);
}
