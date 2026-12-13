import { clockError, type Evidence, type IgnoredReason, type Interval } from "../engine/supply.ts";
import { lagosTime } from "../engine/lagos.ts";

export function hoursAndMinutes(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}m`;
  return m ? `${h}h ${m}m` : `${h}h`;
}

export const stateName = { on: "On", off: "Off", unknown: "Unknown" } as const;

export function describeInterval(i: Interval): string {
  const time = `${stateName[i.state]} from ${lagosTime(i.start)} to ${lagosTime(i.end)}`;
  return i.state === "unknown" ? time : `${time}, ${Math.round(i.confidence)}% confidence`;
}

const devices = (list: Evidence[]) => new Set(list.map((e) => e.deviceId)).size;
const count = (n: number) => `${n} ${n === 1 ? "device" : "devices"}`;

export function explain(i: Interval): string {
  if (i.gap === "no-report") return "No recent report covers this time, so it is marked unknown instead of guessed.";
  if (i.gap === "tie") return "The reports disagree equally, so there is no honest answer until another one arrives.";
  const agree = `${count(devices(i.agree))} reported ${i.state}`;
  const against = i.disagree.length
    ? ` ${count(devices(i.disagree))} said something else for part of this time, which lowers the confidence.`
    : "";
  const alone = devices(i.agree) === 1 ? " One device on its own never scores above 60%." : "";
  return `${agree}.${against}${alone}`;
}

export const ignoredBecause: Record<IgnoredReason, string> = {
  duplicate: "the same report arrived twice",
  "changed-duplicate": "it reused an old report's ID with different details",
  future: "it is dated in the future",
  "contradicts-itself": "the device said on and off at the same moment",
};

export function notes(e: Evidence): string {
  if (e.receivedAt === null) return "Not sent yet";
  const parts = [];
  const late = e.receivedAt - e.at;
  if (late > 2 * 60_000) parts.push(`Arrived ${hoursAndMinutes(late)} late`);
  if (clockError(e)) parts.push(`Clock corrected by ${hoursAndMinutes(Math.abs(clockError(e)))}`);
  return parts.join(". ") || "On time";
}
