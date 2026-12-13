/** The outbox and sync, with a pretend IndexedDB and a pretend server. Also the demo street. */
import "fake-indexeddb/auto";
import { beforeEach, describe, expect, test } from "vitest";
import { sortEvidence, supplyIntervals, type Observation } from "../engine/supply.ts";
import { allObservations, clearObservations, saveObservations } from "../lib/store.ts";
import { HOUR, exampleStreet, falseReport, newStreet, streetRules, switchNetwork, switchPower, tick, type Street } from "../lib/street.ts";
import { sync } from "../lib/sync.ts";

const waiting = (id: string): Observation => ({
  id, deviceId: "phone-1", state: "on", observedAt: 1000, sentAt: null, receivedAt: null,
});

/** Remembers reports by ID, like the real one. `fail` breaks the next call of that kind. */
function fakeServer() {
  const saved = new Map<string, Observation>();
  const server = {
    saved,
    fail: "" as "" | "POST" | "GET",
    fetch: (async (_url: string, init: RequestInit = {}) => {
      const method = init.method ?? "GET";
      if (server.fail === method) throw new TypeError("network");
      if (method === "GET") return Response.json({ observations: [...saved.values()] });
      const body = JSON.parse(String(init.body));
      for (const o of body.observations) {
        if (!saved.has(o.id)) saved.set(o.id, { ...o, sentAt: body.sentAt, receivedAt: 5000 });
      }
      return Response.json({});
    }) as typeof fetch,
  };
  return server;
}

describe("the outbox", () => {
  beforeEach(clearObservations);

  test("reports stay on the phone while there is no network, then go once", async () => {
    const server = fakeServer();
    server.fail = "POST";
    await saveObservations([waiting("a"), waiting("b")]);
    await expect(sync("key", server.fetch)).rejects.toThrow();
    expect((await allObservations()).map((o) => o.receivedAt)).toEqual([null, null]);

    server.fail = "";
    await sync("key", server.fetch);
    expect((await allObservations()).map((o) => o.receivedAt)).toEqual([5000, 5000]);
  });

  test("if the answer is lost the batch is sent again without making copies", async () => {
    const server = fakeServer();
    await saveObservations([waiting("a")]);
    server.fail = "GET"; // saved by the server, but the phone never hears back
    await expect(sync("key", server.fetch)).rejects.toThrow();
    expect((await allObservations())[0].receivedAt).toBeNull();
    server.fail = "";
    await sync("key", server.fetch);
    expect(server.saved.size).toBe(1);
    expect(await allObservations()).toHaveLength(1);
  });

  test("other phones in the household show up", async () => {
    const server = fakeServer();
    server.saved.set("z", { ...waiting("z"), deviceId: "phone-2", sentAt: 1, receivedAt: 1 });
    await sync("key", server.fetch);
    expect((await allObservations()).map((o) => o.deviceId)).toEqual(["phone-2"]);
  });

  test("more than 200 waiting reports are all sent", async () => {
    const server = fakeServer();
    await saveObservations(Array.from({ length: 450 }, (_, i) => waiting(`r${i}`)));
    await sync("key", server.fetch);
    expect(server.saved.size).toBe(450);
  });
});

describe("the demo street", () => {
  const minutes = (s: Street, n: number) => {
    for (let i = 0; i < n; i++) s = tick(s);
    return s;
  };
  const result = (s: Street, from: number) =>
    supplyIntervals(sortEvidence(s.received).used, from, s.now, streetRules);
  const start = Date.parse("2026-01-10T06:00:00+01:00");

  test("a false report does not change the hours", () => {
    const s = minutes(falseReport(minutes(newStreet(start), 60), 2), 30);
    const states = result(s, start + HOUR / 2).map((i) => i.state);
    expect(states).toEqual(["on"]);
  });

  test("with every network cut the time becomes unknown, and reconnecting fills it in", () => {
    let s = minutes(newStreet(start), 60);
    for (let i = 0; i < 5; i++) s = switchNetwork(s, i);
    s = minutes(switchPower(minutes(s, 60)), 60);
    expect(result(s, start + HOUR).at(-1)!.state).toBe("unknown");
    for (let i = 0; i < 5; i++) s = switchNetwork(s, i);
    expect(result(s, start + HOUR).map((i) => i.state)).toEqual(["on", "off"]);
  });

  test("the opening example matches what really happened", () => {
    const s = exampleStreet(start);
    const found = result(s, start + HOUR / 2).filter((i) => i.state !== "unknown");
    expect(found.map((i) => i.state)).toEqual(["on", "off", "on", "off"]);
    expect(found.slice(1).map((i) => i.start)).toEqual(s.truth.slice(1).map((t) => t.at));
  });
});
