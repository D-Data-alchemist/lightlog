"use client";
import { lagosTime } from "../engine/lagos.ts";
import type { Evidence, Ignored, Interval } from "../engine/supply.ts";
import { describeInterval, explain, ignoredBecause, notes } from "./describe.ts";

const SHOWN = 12;

/** "Why this result?": the reports behind one interval, with the ones that disagreed first. */
export function Why({ interval, ignored }: { interval: Interval | undefined; ignored: Ignored[] }) {
  const reports: (Evidence & { counted: string })[] = interval
    ? [
        ...interval.disagree.map((e) => ({ ...e, counted: interval.gap === "tie" ? "Tied" : "Against" })),
        ...interval.agree.map((e) => ({ ...e, counted: "For" })).reverse(),
      ]
    : [];
  return (
    <section className="card" aria-label="Why this result?">
      <h2>Why this result?</h2>
      {!interval ? (
        <p className="muted">Choose a piece of the timeline to see the reports behind it.</p>
      ) : (
        <div aria-live="polite">
          <p><strong>{describeInterval(interval)}.</strong> {explain(interval)}</p>
        </div>
      )}
      {reports.length > 0 && (
        <div className="scroll" tabIndex={0} role="region" aria-label="Reports used">
          <table>
            <thead>
              <tr><th>Device</th><th>Said</th><th>Seen at</th><th>Counted</th><th>Arrival</th></tr>
            </thead>
            <tbody>
              {reports.slice(0, SHOWN).map((e) => (
                <tr key={`${e.deviceId}/${e.id}`}>
                  <td>{e.deviceId}</td>
                  <td>{e.state}</td>
                  <td>{lagosTime(e.at)}</td>
                  <td>{e.counted}</td>
                  <td>{notes(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {reports.length > SHOWN && <p className="muted">And {reports.length - SHOWN} more reports that agree.</p>}
      {ignored.length > 0 && (
        <>
          <h3>Reports that did not count</h3>
          <ul>
            {ignored.slice(-5).map(({ observation: o, reason }, n) => (
              <li key={n}>{o.deviceId} said {o.state} at {lagosTime(o.observedAt)}: {ignoredBecause[reason]}.</li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
