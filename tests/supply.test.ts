import { describe, expect, test } from "vitest";
import { dailyCsv, observationsCsv } from "../engine/csv.ts";
import { DAY, dailyHours, dayStart } from "../engine/lagos.ts";
import {
  sortEvidence, supplyIntervals, type Observation, type PowerState,
} from "../engine/supply.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** A time on Saturday 13 December 2026 in Lagos. "25:00" is 1am the next day. */
function at(clock: string): number {
  const [h, m] = clock.split(":").map(Number);
  return dayStart("2026-12-13") + h * HOUR + m * MINUTE;
}

let n = 0;
/** A report that was seen, sent and received at the same moment, unless told otherwise. */
function report(clock: string, state: PowerState, more: Partial<Observation> = {}): Observation {
  const time = at(clock);
  return { id: `id-${n++}`, deviceId: "a", state, observedAt: time, sentAt: time, receivedAt: time, ...more };
}
const late = (clock: string, state: PowerState, arrived: string, deviceId = "a") =>
  report(clock, state, { deviceId, sentAt: at(arrived), receivedAt: at(arrived) });

const work = (list: Observation[], from: string, to: string) =>
  supplyIntervals(sortEvidence(list).used, at(from), at(to));
/** Short form: ["on 08:00-10:00"] */
const short = (list: Observation[], from: string, to: string) =>
  work(list, from, to).map((i) => {
    const clock = (ms: number) => {
      const minutes = (ms - at("00:00")) / MINUTE;
      return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
    };
    return `${i.state} ${clock(i.start)}-${clock(i.end)}`;
  });

describe("one device", () => {
  test("a report lasts until the next one", () => {
    const list = [report("08:00", "on"), report("10:00", "off"), report("13:30", "on")];
    expect(short(list, "08:00", "14:00")).toEqual(["on 08:00-10:00", "off 10:00-13:30", "on 13:30-14:00"]);
  });

  test("time before the first report is unknown", () => {
    expect(short([report("08:00", "on")], "06:00", "09:00")).toEqual(["unknown 06:00-08:00", "on 08:00-09:00"]);
  });

  test("no reports at all is one unknown interval", () => {
    expect(short([], "06:00", "09:00")).toEqual(["unknown 06:00-09:00"]);
  });

  test("a report is believed for 12 hours, then the rest is unknown", () => {
    const list = [report("01:00", "off"), report("20:00", "on")];
    expect(short(list, "01:00", "21:00")).toEqual(["off 01:00-13:00", "unknown 13:00-20:00", "on 20:00-21:00"]);
  });

  test("saying the same thing again joins up and keeps both reports as reasons", () => {
    const [only] = work([report("08:00", "on"), report("11:00", "on")], "08:00", "12:00");
    expect(only).toMatchObject({ state: "on", confidence: 60 });
    expect(only.agree).toHaveLength(2);
  });

  test("a report from before the range still counts inside it", () => {
    expect(short([report("05:00", "on")], "06:00", "07:00")).toEqual(["on 06:00-07:00"]);
  });
});

describe("late reports", () => {
  test("a late report changes hours that were already worked out", () => {
    const list = [report("08:00", "on"), report("14:00", "on")];
    expect(short(list, "08:00", "15:00")).toEqual(["on 08:00-15:00"]);
    list.push(late("10:00", "off", "16:00"));
    expect(short(list, "08:00", "15:00")).toEqual(["on 08:00-10:00", "off 10:00-14:00", "on 14:00-15:00"]);
  });

  test("the order reports arrive in never changes the answer", () => {
    const list = [
      report("08:00", "on"), report("09:00", "off"), late("08:30", "off", "12:00", "b"),
      report("09:05", "on", { deviceId: "b" }), report("11:00", "on"), { ...report("11:00", "on"), id: "same" },
      report("11:30", "off", { id: "same" }),
    ];
    const expected = work(list, "07:00", "13:00");
    const random = seeded(5);
    for (let i = 0; i < 200; i++) {
      const shuffled = [...list].sort(() => random() - 0.5);
      expect(work(shuffled, "07:00", "13:00")).toEqual(expected);
    }
  });
});

describe("duplicates", () => {
  test("the same report twice counts once", () => {
    const one = report("08:00", "on");
    const again = { ...one, receivedAt: at("08:30"), sentAt: at("08:30") };
    const { used, ignored } = sortEvidence([again, one]);
    expect(used.map((u) => u.receivedAt)).toEqual([at("08:00")]);
    expect(ignored).toEqual([{ observation: again, reason: "duplicate" }]);
  });

  test("an old ID with new details does not rewrite history", () => {
    const one = report("08:00", "on");
    const changed = { ...one, state: "off" as const, receivedAt: at("09:00"), sentAt: at("09:00") };
    const { used, ignored } = sortEvidence([changed, one]);
    expect(used[0].state).toBe("on");
    expect(ignored[0].reason).toBe("changed-duplicate");
  });

  test("two devices may use the same ID", () => {
    const one = report("08:00", "on");
    expect(sortEvidence([one, { ...one, deviceId: "b" }]).used).toHaveLength(2);
  });
});

describe("disagreement", () => {
  const five = (clock: string, state: PowerState) =>
    ["a", "b", "c", "d", "e"].map((deviceId) => report(clock, state, { deviceId }));

  test("one false report against four is outvoted but lowers the confidence", () => {
    const list = [...five("08:00", "on"), report("08:05", "off", { deviceId: "e" }), ...five("08:10", "on")];
    const [only, ...rest] = work(list, "08:00", "08:20");
    expect(rest).toEqual([]);
    expect(only.state).toBe("on");
    expect(only.confidence).toBe(95); // 100, then 80 for a quarter of the time
    expect(only.disagree.map((e) => e.deviceId)).toEqual(["e"]);
  });

  test("one against one is unknown, not a guess", () => {
    const list = [report("08:00", "on"), report("08:05", "off", { deviceId: "b" })];
    expect(short(list, "08:00", "09:00")).toEqual(["on 08:00-08:05", "unknown 08:05-09:00"]);
    expect(work(list, "08:00", "09:00")[1].gap).toBe("tie");
  });

  test("a report older than 15 minutes does not argue with a new one", () => {
    const list = [report("08:00", "on"), report("10:00", "off", { deviceId: "b" })];
    expect(short(list, "08:00", "11:00")).toEqual(["on 08:00-10:00", "off 10:00-11:00"]);
  });

  test("a device that says on and off at the same moment is ignored for that moment", () => {
    const list = [report("08:00", "on"), report("09:00", "on"), report("09:00", "off")];
    const { used, ignored } = sortEvidence(list);
    expect(used).toHaveLength(1);
    expect(ignored.map((i) => i.reason)).toEqual(["contradicts-itself", "contradicts-itself"]);
  });

  test("confidence goes 60, 80, 100 as more devices agree", () => {
    const scores = [1, 2, 3, 5].map((k) => work(five("08:00", "on").slice(0, k), "08:00", "09:00")[0].confidence);
    expect(scores).toEqual([60, 80, 100, 100]);
  });
});

describe("wrong clocks", () => {
  test("a phone three hours fast is corrected using when it says it sent the report", () => {
    const fast = report("11:00", "off", { sentAt: at("11:30"), receivedAt: at("08:30") });
    expect(sortEvidence([fast]).used[0].at).toBe(at("08:00"));
  });

  test("a phone two hours slow is corrected too", () => {
    const slow = report("06:00", "off", { sentAt: at("06:10"), receivedAt: at("08:10") });
    expect(sortEvidence([slow]).used[0].at).toBe(at("08:00"));
  });

  test("a few seconds of delay is not treated as a wrong clock", () => {
    const o = report("08:00", "on", { receivedAt: at("08:00") + 9000 });
    expect(sortEvidence([o]).used[0].at).toBe(at("08:00"));
  });

  test("a report from the future is kept but not counted", () => {
    const o = report("18:00", "on", { sentAt: at("08:00"), receivedAt: at("08:00") });
    const { used, ignored } = sortEvidence([o]);
    expect(used).toEqual([]);
    expect(ignored).toEqual([{ observation: o, reason: "future" }]);
  });
});

describe("days in Lagos", () => {
  test("a night with light is split at midnight in Lagos, not midnight UTC", () => {
    const days = dailyHours(work([report("22:00", "on"), report("26:00", "off")], "22:00", "27:00"));
    expect(days).toEqual([
      { day: "2026-12-13", onMs: 2 * HOUR, offMs: 0, unknownMs: 0, confidence: 60 },
      { day: "2026-12-14", onMs: 2 * HOUR, offMs: HOUR, unknownMs: 0, confidence: 60 },
    ]);
  });

  test("a report at exactly midnight belongs to the new day", () => {
    const days = dailyHours(work([report("24:00", "on")], "24:00", "25:00"));
    expect(days.map((d) => d.day)).toEqual(["2026-12-14"]);
  });

  test("a day with nothing known has no confidence score", () => {
    expect(dailyHours(work([], "00:00", "24:00"))[0]).toMatchObject({ unknownMs: DAY, confidence: null });
  });
});

describe("export", () => {
  test("daily hours", () => {
    const days = dailyHours(work([report("06:00", "on"), report("07:30", "off")], "00:00", "12:00"));
    expect(dailyCsv(days)).toBe(
      "day_lagos,hours_on,hours_off,hours_unknown,confidence_percent\r\n2026-12-13,1.50,4.50,6.00,60\r\n",
    );
  });

  test("every report is in the file, with the reason if it did not count", () => {
    const one = report("08:00", "on", { id: "x" });
    const text = observationsCsv([one, { ...one, receivedAt: at("09:00"), sentAt: at("09:00") }]);
    const rows = text.trim().split("\r\n").slice(1);
    expect(rows[0]).toBe("a,x,on,2026-12-13T08:00:00+01:00,2026-12-13T08:00:00+01:00,2026-12-13T08:00:00+01:00,");
    expect(rows[1].endsWith(",duplicate")).toBe(true);
  });
});

function seeded(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

test("500 random logs: intervals touch, never overlap, and every day adds up", () => {
  const random = seeded(11);
  for (let run = 0; run < 500; run++) {
    const list = Array.from({ length: Math.floor(random() * 40) }, () => {
      const minute = Math.floor(random() * 72 * 60);
      const seen = at("00:00") + minute * MINUTE;
      const arrived = seen + Math.floor(random() * 6 * HOUR);
      const skew = random() < 0.2 ? Math.floor((random() - 0.5) * 8 * HOUR) : 0;
      return report("00:00", random() < 0.5 ? "on" : "off", {
        deviceId: "abc"[Math.floor(random() * 3)],
        observedAt: seen + skew, sentAt: arrived + skew, receivedAt: arrived,
      });
    });
    const from = at("00:00");
    const to = from + 3 * DAY;
    const intervals = supplyIntervals(sortEvidence(list).used, from, to);
    expect(intervals[0].start).toBe(from);
    expect(intervals.at(-1)!.end).toBe(to);
    intervals.slice(1).forEach((i, k) => expect(i.start).toBe(intervals[k].end));
    const days = dailyHours(intervals);
    expect(days).toHaveLength(3);
    for (const d of days) expect(d.onMs + d.offMs + d.unknownMs).toBe(DAY);
  }
}, 60_000);
