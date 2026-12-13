/** The two API actions. The database is passed in, so tests can use PGlite or a real server. */
import { createHash } from "node:crypto";
import type { Observation } from "../engine/supply.ts";

export type Queryable = {
  query(sql: string, params?: unknown[]): Promise<{ rows: unknown[] }>;
};

const MAX_BODY = 64_000;
const MAX_BATCH = 200;
const MAX_ROWS = 10_000;
const DAYS_BACK = 60;

const ID = /^[A-Za-z0-9-]{1,64}$/;
const KEY = /^Bearer ([a-f0-9]{64})$/;
const isTime = (v: unknown) => Number.isSafeInteger(v) && (v as number) > 0 && (v as number) < 4e12;

/** There are no accounts. Knowing the long random household key is what gives access. */
function homeId(request: Request): string | null {
  const key = KEY.exec(request.headers.get("authorization") ?? "")?.[1];
  return key ? createHash("sha256").update(key).digest("hex") : null;
}

const problem = (status: number, error: string) => Response.json({ error }, { status });
const noKey = () => problem(401, "Send a household key.");

type Batch = { sentAt: number; observations: Pick<Observation, "id" | "deviceId" | "state" | "observedAt">[] };

function parseBatch(text: string): Batch | string {
  let body: Batch;
  try {
    body = JSON.parse(text);
  } catch {
    return "The body is not JSON.";
  }
  if (!isTime(body?.sentAt)) return "sentAt must be a time in milliseconds.";
  const list = body.observations;
  if (!Array.isArray(list) || list.length === 0 || list.length > MAX_BATCH) {
    return `Send between 1 and ${MAX_BATCH} observations.`;
  }
  const bad = list.findIndex(
    (o) =>
      !ID.test(String(o?.id)) ||
      !ID.test(String(o?.deviceId)) ||
      (o?.state !== "on" && o?.state !== "off") ||
      !isTime(o?.observedAt),
  );
  return bad === -1 ? body : `Observation ${bad} is not valid.`;
}

/** Add a batch. Sending the same batch again changes nothing and still succeeds. */
export async function postObservations(request: Request, db: Queryable, now = Date.now()): Promise<Response> {
  const home = homeId(request);
  if (!home) return noKey();
  const text = await request.text();
  if (text.length > MAX_BODY) return problem(413, "That batch is too big.");
  const batch = parseBatch(text);
  if (typeof batch === "string") return problem(400, batch);

  const { rows } = await db.query(
    `INSERT INTO observations (home_id, device_id, id, state, observed_at, sent_at, received_at)
     SELECT $1, o."deviceId", o.id, o.state, to_timestamp(o."observedAt" / 1000.0),
            to_timestamp($3::bigint / 1000.0), to_timestamp($4::bigint / 1000.0)
     FROM jsonb_to_recordset($2::jsonb) AS o(id text, "deviceId" text, state text, "observedAt" bigint)
     ON CONFLICT DO NOTHING
     RETURNING id`,
    [home, JSON.stringify(batch.observations), batch.sentAt, now],
  );
  return Response.json({ saved: rows.length, alreadyHad: batch.observations.length - rows.length });
}

/** Every report this household has made in the last 60 days. */
export async function getObservations(request: Request, db: Queryable, now = Date.now()): Promise<Response> {
  const home = homeId(request);
  if (!home) return noKey();
  const { rows } = await db.query(
    `SELECT id, device_id AS "deviceId", state,
            (extract(epoch FROM observed_at) * 1000)::float8 AS "observedAt",
            (extract(epoch FROM sent_at) * 1000)::float8 AS "sentAt",
            (extract(epoch FROM received_at) * 1000)::float8 AS "receivedAt"
     FROM observations
     WHERE home_id = $1 AND observed_at > to_timestamp($2::bigint / 1000.0)
     ORDER BY observed_at DESC
     LIMIT ${MAX_ROWS}`,
    [home, now - DAYS_BACK * 86_400_000],
  );
  return Response.json({ observations: rows });
}
