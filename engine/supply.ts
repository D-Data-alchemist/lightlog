/**
 * Turns reports of "on" and "off" into hours of supply. Pure functions: no clock,
 * no database, no browser. Nothing is ever updated in place. When a late report
 * arrives, everything is worked out again from all the reports.
 *
 * All times are milliseconds since 1970, in UTC. See lagos.ts for days.
 */
export type PowerState = "on" | "off";

/** One report, exactly as it was made. Never edited. */
export type Observation = {
  /** Made on the phone, so a retry carries the same ID. Unique per device. */
  id: string;
  deviceId: string;
  state: PowerState;
  /** When the person saw it, by the phone's clock. */
  observedAt: number;
  /** When the phone sent it, by the phone's clock. Null until sent. */
  sentAt: number | null;
  /** When the server got it, by the server's clock. Null until sent. */
  receivedAt: number | null;
};

export type IgnoredReason = "duplicate" | "changed-duplicate" | "future" | "contradicts-itself";
export type Ignored = { observation: Observation; reason: IgnoredReason };

/** A report that counts. `at` is observedAt, corrected if the phone's clock was wrong. */
export type Evidence = Observation & { at: number };

export type Interval = {
  start: number;
  end: number;
  state: PowerState | "unknown";
  /** Why it is unknown. Null when it is known. */
  gap: "no-report" | "tie" | null;
  /** 0 to 100. Always 0 when unknown. */
  confidence: number;
  agree: Evidence[];
  disagree: Evidence[];
};

export type Rules = {
  /** How long a report is believed if nothing newer arrives. */
  holdMs: number;
  /** Reports this close to the newest one are counted as votes beside it. */
  windowMs: number;
};

const MINUTE = 60_000;
export const defaultRules: Rules = { holdMs: 12 * 60 * MINUTE, windowMs: 15 * MINUTE };

/** Phone clocks within this much of the server's are taken as right. */
export const CLOCK_TOLERANCE = 2 * MINUTE;

/** How much to trust a result by how many devices back it: one, two, three or more. */
const BACKING = [0, 0.6, 0.8, 1];

export function clockError(o: Observation): number {
  if (o.sentAt === null || o.receivedAt === null) return 0;
  const error = o.receivedAt - o.sentAt;
  return Math.abs(error) > CLOCK_TOLERANCE ? error : 0;
}

const keyOf = (o: Observation) => `${o.deviceId}/${o.id}`;
const sameReport = (a: Observation, b: Observation) =>
  a.state === b.state && a.observedAt === b.observedAt;

/** An order that depends only on the reports, never on how they were listed. */
function byArrival(a: Observation, b: Observation): number {
  // Two unsent reports give Infinity - Infinity = NaN, which falls through to the next rule.
  return (
    (a.receivedAt ?? Infinity) - (b.receivedAt ?? Infinity) ||
    a.observedAt - b.observedAt ||
    (a.state < b.state ? -1 : a.state > b.state ? 1 : 0)
  );
}

/** Decide which reports count, fix clocks, and say why the rest do not count. */
export function sortEvidence(observations: Observation[]): { used: Evidence[]; ignored: Ignored[] } {
  const ignored: Ignored[] = [];
  const first = new Map<string, Observation>();

  for (const o of [...observations].sort(byArrival)) {
    const earlier = first.get(keyOf(o));
    if (earlier) {
      const reason = sameReport(earlier, o) ? "duplicate" : "changed-duplicate";
      ignored.push({ observation: o, reason });
    } else {
      first.set(keyOf(o), o);
    }
  }

  const byInstant = new Map<string, Evidence[]>();
  for (const o of first.values()) {
    const at = o.observedAt + clockError(o);
    if (o.receivedAt !== null && at > o.receivedAt + CLOCK_TOLERANCE) {
      ignored.push({ observation: o, reason: "future" });
      continue;
    }
    const key = `${o.deviceId}/${at}`;
    byInstant.set(key, [...(byInstant.get(key) ?? []), { ...o, at }]);
  }

  const used: Evidence[] = [];
  for (const group of byInstant.values()) {
    if (group.some((e) => e.state !== group[0].state)) {
      // One device said on and off at the same instant. Neither can be trusted.
      for (const e of group) {
        ignored.push({ observation: first.get(keyOf(e))!, reason: "contradicts-itself" });
      }
    } else {
      used.push(...group);
    }
  }
  used.sort((a, b) => a.at - b.at || (keyOf(a) < keyOf(b) ? -1 : 1));
  return { used, ignored };
}

/** Let each device's latest report vote. Ties are unknown, never guessed. */
function vote(voters: Evidence[]): Pick<Interval, "state" | "gap" | "confidence" | "agree" | "disagree"> {
  const on = voters.filter((v) => v.state === "on");
  const off = voters.filter((v) => v.state === "off");
  if (on.length === off.length) {
    return { state: "unknown", gap: "tie", confidence: 0, agree: [], disagree: voters };
  }
  const [agree, disagree] = on.length > off.length ? [on, off] : [off, on];
  const share = agree.length / voters.length;
  const backing = BACKING[Math.min(agree.length, 3)];
  return {
    state: agree[0].state,
    gap: null,
    confidence: Math.round(100 * share * backing),
    agree,
    disagree,
  };
}

const noReport: Omit<Interval, "start" | "end"> = {
  state: "unknown", gap: "no-report", confidence: 0, agree: [], disagree: [],
};

/** Cover every moment from `from` to `to` with on, off or unknown. */
export function supplyIntervals(
  used: Evidence[],
  from: number,
  to: number,
  rules: Rules = defaultRules,
): Interval[] {
  const out: Interval[] = [];
  const add = (start: number, end: number, rest: Omit<Interval, "start" | "end">) => {
    const a = Math.max(start, from);
    const b = Math.min(end, to);
    if (a < b) append(out, { start: a, end: b, ...rest, agree: [...rest.agree], disagree: [...rest.disagree] });
  };

  const latest = new Map<string, Evidence>(); // each device's newest report so far
  add(-Infinity, used[0]?.at ?? Infinity, noReport);

  for (let i = 0; i < used.length; i++) {
    const { at } = used[i];
    latest.set(used[i].deviceId, used[i]);
    if (used[i + 1]?.at === at) continue; // take reports made at the same instant together

    const next = used[i + 1]?.at ?? Infinity;
    const believedUntil = Math.min(next, at + rules.holdMs);
    const voters = [...latest.values()].filter((v) => v.at >= at - rules.windowMs);
    add(at, believedUntil, vote(voters));
    add(believedUntil, next, noReport);
  }
  return out;
}

/** Add an interval, joining it to the one before if they say the same thing. */
function append(out: Interval[], next: Interval): void {
  const last = out.at(-1);
  if (!last || last.state !== next.state || last.gap !== next.gap) {
    out.push(next);
    return;
  }
  const a = last.end - last.start;
  const b = next.end - next.start;
  last.confidence = (last.confidence * a + next.confidence * b) / (a + b);
  last.end = next.end;
  last.agree = union(last.agree, next.agree);
  last.disagree = union(last.disagree, next.disagree);
}

const union = (a: Evidence[], b: Evidence[]) => [...new Set([...a, ...b])];
