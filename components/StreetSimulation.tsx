"use client";
import { useEffect, useMemo, useState } from "react";
import { lagosTime } from "../engine/lagos.ts";
import { sortEvidence, supplyIntervals, type Interval } from "../engine/supply.ts";
import {
  HOUR, exampleStreet, falseReport, streetRules, switchNetwork, switchPower, tick, type Street,
} from "../lib/street.ts";
import { hoursAndMinutes } from "./describe.ts";
import { Limits } from "./LightLog.tsx";
import { Legend, Timeline } from "./Timeline.tsx";
import { Why } from "./Why.tsx";

const TICK_MS = 250; // one pretend minute
const VIEW = 6 * HOUR;
const START = Date.parse("2026-01-10T06:00:00+01:00");

/** What really happened, in the same shape as the engine's answer. */
function truthIntervals(s: Street, from: number): Interval[] {
  return s.truth
    .map((t, i) => ({
      start: Math.max(t.at, from), end: s.truth[i + 1]?.at ?? s.now, state: t.state,
      gap: null, confidence: 100, agree: [], disagree: [],
    }))
    .filter((i) => i.end > i.start);
}

const total = (intervals: Interval[], state: Interval["state"]) =>
  intervals.reduce((sum, i) => sum + (i.state === state ? i.end - i.start : 0), 0);

export function StreetSimulation() {
  const [street, setStreet] = useState(() => exampleStreet(START));
  const [running, setRunning] = useState(false);
  const [selected, setSelected] = useState<number | null>(START + 5.2 * HOUR);
  const [message, setMessage] = useState("Chidi's reports are waiting for a network. Reconnect that home and watch them arrive late.");

  useEffect(() => {
    if (!running) return;
    const timer = setInterval(() => setStreet(tick), TICK_MS);
    return () => clearInterval(timer);
  }, [running]);

  const from = street.now - VIEW;
  const { intervals, ignored } = useMemo(() => {
    const { used, ignored } = sortEvidence(street.received);
    return { ignored, intervals: supplyIntervals(used, from, street.now, streetRules) };
  }, [street.received, street.now, from]);
  const truth = truthIntervals(street, from);

  function act(next: Street, text: string) {
    setStreet(next);
    setMessage(text);
  }
  const row = (label: string, list: Interval[]) => [{ label, start: from, end: street.now, intervals: list }];
  const ticks = [0, 2, 4, 6].map((h) => lagosTime(from + h * HOUR));

  return (
    <>
      <section className="card" aria-label="Street">
        <p className="badge">Simulation running in your browser</p>
        <div className="title">
          <h2>Five homes on one street</h2>
          <p className="clock">{lagosTime(street.now)}</p>
        </div>
        <p className="muted">Each home checks in every 10 pretend minutes. LightLog sees only what they send.</p>
        <div className="actions">
          <button
            type="button"
            className="button primary"
            onClick={() =>
              act(switchPower(street), street.power === "on"
                ? "Power cut. Homes with a network reported it at once."
                : "Power is back. Homes with a network reported it at once.")
            }
          >
            {street.power === "on" ? "Cut the power" : "Restore the power"}
          </button>
          <button type="button" className="button" onClick={() => setRunning(!running)}>
            {running ? "Pause time" : "Let time run"}
          </button>
          <button
            type="button"
            className="button"
            onClick={() => {
              let next = street;
              for (let i = 0; i < 30; i++) next = tick(next);
              act(next, "Thirty minutes passed.");
            }}
          >
            Skip 30 minutes
          </button>
        </div>
        <ul className="homes">
          {street.homes.map((home, i) => (
            <li key={home.name} data-power={street.power}>
              <p className="home-name"><span className="lamp" aria-hidden="true" />{home.name}</p>
              <p className="muted">
                {home.online ? "Connected" : "No network"}
                {home.waiting.length > 0 && `, ${home.waiting.length} waiting`}
              </p>
              <button
                type="button"
                className="button small"
                aria-label={`${home.online ? "Cut" : "Reconnect"} ${home.name}'s network`}
                onClick={() =>
                  act(switchNetwork(street, i), home.online
                    ? `${home.name} lost network. Their reports will wait on the phone.`
                    : `${home.waiting.length} late reports arrived from ${home.name}. Everything was worked out again.`)
                }
              >
                {home.online ? "Cut network" : "Reconnect"}
              </button>
              <button
                type="button"
                className="button small"
                aria-label={`Send a false report from ${home.name}`}
                onClick={() => {
                  const next = falseReport(street, i);
                  act(next, home.online
                    ? `${home.name} said the power is ${street.power === "on" ? "off" : "on"}. Let time run to see what it changes.`
                    : `${home.name} has no network, so the false report is waiting too.`);
                }}
              >
                False report
              </button>
            </li>
          ))}
        </ul>
        <p className="message" role="status">{message}</p>
      </section>

      <section className="card" aria-label="Result">
        <div className="title"><h2>Last 6 hours</h2><Legend /></div>
        <Timeline rows={[...row("Real", truth)]} ticks={[]} />
        <Timeline rows={[...row("LightLog", intervals)]} ticks={ticks} selected={selected} onSelect={setSelected} />
        <p>
          The power was really on for <strong>{hoursAndMinutes(total(truth, "on"))}</strong>. LightLog worked out{" "}
          <strong>{hoursAndMinutes(total(intervals, "on"))}</strong>, with{" "}
          <strong>{hoursAndMinutes(total(intervals, "unknown"))}</strong> unknown.
        </p>
      </section>

      <Why interval={intervals.find((i) => selected !== null && i.start <= selected && selected < i.end)} ignored={ignored} />
      <Limits />
    </>
  );
}
