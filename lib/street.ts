/**
 * A pretend street of five homes, for the demo. It knows the truth about the power,
 * but the engine only gets the reports the homes manage to send.
 */
import type { Observation, PowerState, Rules } from "../engine/supply.ts";

const MINUTE = 60_000;
export const HOUR = 60 * MINUTE;

/** These homes check in every 10 minutes, so silence means something much sooner. */
export const streetRules: Rules = { holdMs: 30 * MINUTE, windowMs: 15 * MINUTE };
const CHECK_IN = 10;
const KEEP = 12 * HOUR;

export type Home = { name: string; online: boolean; waiting: Observation[] };
export type Street = {
  now: number;
  power: PowerState;
  /** What really happened: each change of power. */
  truth: { at: number; state: PowerState }[];
  homes: Home[];
  received: Observation[];
  nextId: number;
};

export function newStreet(now: number): Street {
  return {
    now,
    power: "on",
    truth: [{ at: now, state: "on" }],
    homes: ["Ade", "Bola", "Chidi", "Dayo", "Ebun"].map((name) => ({ name, online: true, waiting: [] })),
    received: [],
    nextId: 1,
  };
}

/** One home makes a report. It is sent now, or waits until the network is back. */
function report(s: Street, index: number, state: PowerState, observedAt: number): Street {
  const home = s.homes[index];
  const made: Observation = {
    id: `r${s.nextId}`, deviceId: home.name, state, observedAt, sentAt: null, receivedAt: null,
  };
  const homes = s.homes.with(index, { ...home, waiting: [...home.waiting, made] });
  return deliver({ ...s, homes, nextId: s.nextId + 1 }, index);
}

function deliver(s: Street, index: number): Street {
  const home = s.homes[index];
  if (!home.online || home.waiting.length === 0) return s;
  const arrived = home.waiting.map((o) => ({ ...o, sentAt: s.now, receivedAt: s.now }));
  return {
    ...s,
    homes: s.homes.with(index, { ...home, waiting: [] }),
    received: [...s.received, ...arrived],
  };
}

/** Let one minute pass. Homes check in at different minutes. */
export function tick(s: Street): Street {
  let next: Street = { ...s, now: s.now + MINUTE };
  const minute = Math.floor(next.now / MINUTE);
  s.homes.forEach((_, i) => {
    if ((minute + i * 2) % CHECK_IN === 0) next = report(next, i, next.power, next.now);
  });
  const oldest = next.now - KEEP;
  if (next.received.some((o) => o.observedAt < oldest)) {
    next = { ...next, received: next.received.filter((o) => o.observedAt >= oldest) };
  }
  return next;
}

/** A second passes, so a tap never has the same time as a check-in just before it. */
const aMoment = (s: Street): Street => ({ ...s, now: s.now + 1000 });

export function switchPower(before: Street): Street {
  const s = aMoment(before);
  const power = s.power === "on" ? "off" : "on";
  let next: Street = { ...s, power, truth: [...s.truth, { at: s.now, state: power }] };
  s.homes.forEach((_, i) => (next = report(next, i, power, s.now)));
  return next;
}

export function switchNetwork(s: Street, index: number): Street {
  const home = s.homes[index];
  return deliver({ ...s, homes: s.homes.with(index, { ...home, online: !home.online }) }, index);
}

/** One home says the opposite of the truth. Its next check-in is honest again. */
export function falseReport(before: Street, index: number): Street {
  const s = aMoment(before);
  return report(s, index, s.power === "on" ? "off" : "on", s.now);
}

/** Six hours that already happened, so there is something to look at. */
export function exampleStreet(start: number): Street {
  let s = newStreet(start);
  const run = (minutes: number) => {
    for (let i = 0; i < minutes; i++) s = tick(s);
  };
  run(75);
  s = switchPower(s); // off at 1h15
  run(95);
  s = switchPower(s); // on at 2h50
  run(70);
  s = switchNetwork(s, 2); // Chidi loses network at 4h00
  run(45);
  s = switchPower(s); // off at 4h45, Chidi can't say so yet
  run(50);
  s = falseReport(s, 4); // Ebun says "on" at 5h35
  run(25);
  return s;
}
