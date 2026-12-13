"use client";
/** The household page: one tap to report, then days, hours and reasons. No storage or network here. */
import { useMemo, useState, type ReactNode } from "react";
import { dailyCsv, observationsCsv } from "../engine/csv.ts";
import { DAY, dailyHours, dayStart, lagosDay, lagosTime } from "../engine/lagos.ts";
import { sortEvidence, supplyIntervals, type Observation, type PowerState } from "../engine/supply.ts";
import { hoursAndMinutes } from "./describe.ts";
import { Legend, Timeline } from "./Timeline.tsx";
import { Why } from "./Why.tsx";

const DAYS_SHOWN = 7;

const dayName = (day: string) =>
  new Date(`${day}T12:00:00Z`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" });

function download(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/csv" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}

type Props = {
  observations: Observation[];
  now: number;
  onReport: (state: PowerState) => void;
  /** Where the reports are: on this phone, sent, waiting. */
  saved: string;
  children?: ReactNode;
};

export function LightLog({ observations, now, onReport, saved, children }: Props) {
  const [selected, setSelected] = useState<number | null>(null);

  const { ignored, intervals, days } = useMemo(() => {
    const { used, ignored } = sortEvidence(observations);
    const today = dayStart(lagosDay(now));
    const firstDay = used.length ? dayStart(lagosDay(used[0].at)) : today;
    const from = Math.max(firstDay, today - (DAYS_SHOWN - 1) * DAY);
    const intervals = supplyIntervals(used, from, now);
    return { ignored, intervals, days: dailyHours(intervals) };
  }, [observations, now]);

  const current = intervals.at(-1);
  const status =
    !current || current.state === "unknown"
      ? current?.gap === "tie" ? "Reports disagree" : "No recent report"
      : `Power is ${current.state}`;

  return (
    <>
      <section className="card now" aria-label="Report">
        <div role="status">
          <p className="big">{status}</p>
          <p className="muted">
            {current && current.state !== "unknown" ? `Since ${lagosTime(current.start)}. ` : "Tap what you see now. "}
            {saved}
          </p>
        </div>
        <div className="taps">
          <button type="button" className="button primary" onClick={() => onReport("on")}>Light is on</button>
          <button type="button" className="button" onClick={() => onReport("off")}>Light is off</button>
        </div>
      </section>

      <section className="card" aria-label="Last days">
        <div className="title"><h2>Last {DAYS_SHOWN} days</h2><Legend /></div>
        <Timeline
          rows={days.map((d) => ({ label: dayName(d.day), start: dayStart(d.day), end: dayStart(d.day) + DAY, intervals }))}
          ticks={["00:00", "06:00", "12:00", "18:00", "24:00"]}
          selected={selected}
          onSelect={setSelected}
        />
        <div className="scroll" tabIndex={0} role="region" aria-label="Daily hours">
          <table>
            <thead>
              <tr><th>Day</th><th>On</th><th>Off</th><th>Unknown</th><th>Confidence</th></tr>
            </thead>
            <tbody>
              {[...days].reverse().map((d) => (
                <tr key={d.day}>
                  <td>{dayName(d.day)}</td>
                  <td>{hoursAndMinutes(d.onMs)}</td>
                  <td>{hoursAndMinutes(d.offMs)}</td>
                  <td>{hoursAndMinutes(d.unknownMs)}</td>
                  <td>{d.confidence === null ? "None" : `${d.confidence}%`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="actions">
          <button type="button" className="button" onClick={() => download("lightlog-daily.csv", dailyCsv(days))}>
            Download daily hours
          </button>
          <button
            type="button"
            className="button"
            disabled={!observations.length}
            onClick={() => download("lightlog-reports.csv", observationsCsv(observations))}
          >
            Download every report
          </button>
        </div>
      </section>

      <Why interval={intervals.find((i) => selected !== null && i.start <= selected && selected < i.end)} ignored={ignored} />
      {children}
      <Limits />
    </>
  );
}

export function Limits() {
  return (
    <p className="muted limits">
      LightLog is a record of what people reported. It is not a meter reading, and it does not prove that you
      qualify for compensation or a refund.
    </p>
  );
}
