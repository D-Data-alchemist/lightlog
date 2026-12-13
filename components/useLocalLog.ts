"use client";
import { useCallback, useEffect, useState } from "react";
import type { Observation, PowerState } from "../engine/supply.ts";
import { deviceId } from "../lib/identity.ts";
import { allObservations, saveObservations } from "../lib/store.ts";

/** This device's reports and a clock. `now` is null until the page is running in a browser. */
export function useLocalLog() {
  const [observations, setObservations] = useState<Observation[]>([]);
  const [now, setNow] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);

  const reload = useCallback(async () => {
    try {
      setObservations(await allObservations());
    } catch {
      setFailed(true);
    }
    setNow(Date.now());
  }, []);

  useEffect(() => {
    void reload();
    const timer = setInterval(() => setNow(Date.now()), 15_000);
    return () => clearInterval(timer);
  }, [reload]);

  async function add(state: PowerState) {
    const report: Observation = {
      id: crypto.randomUUID(), deviceId: deviceId(), state,
      observedAt: Date.now(), sentAt: null, receivedAt: null,
    };
    try {
      await saveObservations([report]); // on disk before the screen says so
      await reload();
    } catch {
      setFailed(true);
    }
  }
  return { observations, now, failed, add, reload };
}
