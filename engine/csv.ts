import { lagosStamp, type DailyHours } from "./lagos.ts";
import { sortEvidence, type Observation } from "./supply.ts";

const hours = (ms: number) => (ms / 3_600_000).toFixed(2);
const lines = (rows: (string | number)[][]) => rows.map((r) => r.join(",")).join("\r\n") + "\r\n";

export function dailyCsv(days: DailyHours[]): string {
  return lines([
    ["day_lagos", "hours_on", "hours_off", "hours_unknown", "confidence_percent"],
    ...days.map((d) => [d.day, hours(d.onMs), hours(d.offMs), hours(d.unknownMs), d.confidence ?? ""]),
  ]);
}

/** Every report as it was made, including the ones that did not count and why. */
export function observationsCsv(observations: Observation[]): string {
  const ignored = new Map(sortEvidence(observations).ignored.map((i) => [i.observation, i.reason]));
  const stamp = (ms: number | null) => (ms === null ? "" : lagosStamp(ms));
  return lines([
    ["device_id", "report_id", "state", "observed_at", "sent_at", "received_at", "ignored_because"],
    ...[...observations]
      .sort((a, b) => a.observedAt - b.observedAt)
      .map((o) => [
        o.deviceId, o.id, o.state, stamp(o.observedAt), stamp(o.sentAt), stamp(o.receivedAt),
        ignored.get(o) ?? "",
      ]),
  ]);
}
