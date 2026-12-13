"use client";
import type { Interval } from "../engine/supply.ts";
import { describeInterval } from "./describe.ts";

export type Row = { label: string; start: number; end: number; intervals: Interval[] };

type Props = {
  rows: Row[];
  ticks: string[];
  /** A moment inside the chosen interval. */
  selected?: number | null;
  onSelect?: (at: number) => void;
};

/** Bars of on, off and unknown time. Each piece is a button that explains itself. */
export function Timeline({ rows, ticks, selected, onSelect }: Props) {
  return (
    <div className="timeline">
      {rows.map((row) => (
        <div className="row" key={row.label}>
          <span className="row-label">{row.label}</span>
          <div className="bar">
            {row.intervals
              .filter((i) => i.end > row.start && i.start < row.end)
              .map((i) => {
                const start = Math.max(i.start, row.start);
                const end = Math.min(i.end, row.end);
                const at = (ms: number) => `${((ms - row.start) / (row.end - row.start)) * 100}%`;
                const style = { left: at(start), width: `calc(${at(row.start + end - start)} - 1px)` };
                const chosen = selected != null && i.start <= selected && selected < i.end;
                return onSelect ? (
                  <button
                    key={start}
                    type="button"
                    className={`piece ${i.state}`}
                    style={style}
                    aria-pressed={chosen}
                    aria-label={`${row.label}: ${describeInterval(i)}`}
                    title={describeInterval(i)}
                    onClick={() => onSelect(start)}
                  />
                ) : (
                  <span key={start} className={`piece ${i.state}`} style={style} title={describeInterval(i)} />
                );
              })}
          </div>
        </div>
      ))}
      <div className="row ticks" aria-hidden="true">
        <span className="row-label" />
        <div>{ticks.map((t, n) => <span key={n}>{t}</span>)}</div>
      </div>
    </div>
  );
}

export function Legend() {
  return (
    <ul className="legend">
      <li><span className="piece on" /> On</li>
      <li><span className="piece off" /> Off</li>
      <li><span className="piece unknown" /> Unknown</li>
    </ul>
  );
}
