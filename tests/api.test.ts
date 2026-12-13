/**
 * The API against PostgreSQL. Here that is PGlite, which is PostgreSQL running inside Node.
 * With TEST_DATABASE_URL set, as in CI, the same tests also run against a real server.
 */
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { afterAll, describe, expect, test } from "vitest";
import type { Observation } from "../engine/supply.ts";
import { getObservations, postObservations, type Queryable } from "../lib/api.ts";

const schema = readFileSync(new URL("../lib/schema.sql", import.meta.url), "utf8");
const NOW = Date.parse("2026-12-13T12:00:00.123Z");
const newKey = () => randomBytes(32).toString("hex");

const request = (key: string, body?: unknown) =>
  new Request("http://test/api/observations", {
    method: body === undefined ? "GET" : "POST",
    headers: { authorization: `Bearer ${key}` },
    body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body),
  });

const one = (id: string, more = {}) => ({
  id, deviceId: "phone-1", state: "on", observedAt: NOW - 3_600_123, ...more,
});

function suite(name: string, db: Queryable) {
  const post = async (key: string, body: unknown, now = NOW) => {
    const response = await postObservations(request(key, body), db, now);
    return { status: response.status, body: await response.json() };
  };
  const list = async (key: string): Promise<Observation[]> =>
    (await (await getObservations(request(key), db, NOW)).json()).observations;

  describe(name, () => {
    test("saves a batch and gives back exactly what was sent, to the millisecond", async () => {
      const key = newKey();
      const { status, body } = await post(key, { sentAt: NOW - 50, observations: [one("a"), one("b", { state: "off" })] });
      expect(status).toBe(200);
      expect(body).toEqual({ saved: 2, alreadyHad: 0 });
      expect((await list(key)).find((o) => o.id === "a")).toEqual({
        ...one("a"), sentAt: NOW - 50, receivedAt: NOW,
      });
    });

    test("sending the same batch again adds nothing and keeps the first arrival time", async () => {
      const key = newKey();
      const batch = { sentAt: NOW, observations: [one("a"), one("b")] };
      await post(key, batch);
      expect((await post(key, { ...batch, sentAt: NOW + 9000 }, NOW + 9000)).body).toEqual({ saved: 0, alreadyHad: 2 });
      expect((await list(key)).map((o) => o.receivedAt)).toEqual([NOW, NOW]);
    });

    test("a batch that is half new saves only the new half", async () => {
      const key = newKey();
      await post(key, { sentAt: NOW, observations: [one("a")] });
      const repeat = { sentAt: NOW, observations: [one("a"), one("b"), one("b")] };
      expect((await post(key, repeat)).body).toEqual({ saved: 1, alreadyHad: 2 });
    });

    test("five copies of a batch at the same time save it once", async () => {
      const key = newKey();
      const batch = { sentAt: NOW, observations: [one("a"), one("b"), one("c")] };
      const results = await Promise.all(Array.from({ length: 5 }, () => post(key, batch)));
      expect(results.reduce((sum, r) => sum + r.body.saved, 0)).toBe(3);
      expect(await list(key)).toHaveLength(3);
    });

    test("reusing an ID with a different state does not change the first report", async () => {
      const key = newKey();
      await post(key, { sentAt: NOW, observations: [one("a")] });
      await post(key, { sentAt: NOW, observations: [one("a", { state: "off" })] });
      expect((await list(key)).map((o) => o.state)).toEqual(["on"]);
    });

    test("one household cannot see another's reports", async () => {
      const key = newKey();
      await post(key, { sentAt: NOW, observations: [one("a")] });
      expect(await list(newKey())).toEqual([]);
      expect((await post("short", { sentAt: NOW, observations: [one("a")] })).status).toBe(401);
    });

    test("bad input is refused and nothing from that batch is saved", async () => {
      const key = newKey();
      const bad: unknown[] = [
        "not json",
        "null",
        { observations: [one("a")] },
        { sentAt: NOW, observations: [] },
        { sentAt: NOW, observations: Array.from({ length: 201 }, (_, i) => one(`x${i}`)) },
        { sentAt: NOW, observations: [one("a"), null] },
        { sentAt: NOW, observations: [one("a"), one("b", { state: "maybe" })] },
        { sentAt: NOW, observations: [one("a"), one("=1+1")] },
        { sentAt: NOW, observations: [one("a", { observedAt: "yesterday" })] },
      ];
      for (const body of bad) expect((await post(key, body)).status).toBe(400);
      expect((await post(key, "x".repeat(70_000))).status).toBe(413);
      expect(await list(key)).toEqual([]);
    });

    test("the database refuses to change or delete a report", async () => {
      await post(newKey(), { sentAt: NOW, observations: [one("a")] });
      await expect(db.query("UPDATE observations SET state = 'off'")).rejects.toThrow("append-only");
      await expect(db.query("DELETE FROM observations")).rejects.toThrow("append-only");
    });
  });
}

const lite = new PGlite();
await lite.exec(schema);
afterAll(() => lite.close());
suite("PostgreSQL inside Node (PGlite)", lite);

const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 });
  await pool.query(schema);
  afterAll(() => pool.end());
  suite("PostgreSQL server", pool);
}
