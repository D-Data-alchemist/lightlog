"use client";
import { useCallback, useEffect, useState } from "react";
import { LightLog } from "../components/LightLog.tsx";
import { useLocalLog } from "../components/useLocalLog.ts";
import { homeKey, isHomeKey, setHomeKey } from "../lib/identity.ts";
import { clearObservations } from "../lib/store.ts";
import { sync } from "../lib/sync.ts";

const SYNC_EVERY = 60_000;

/**
 * Keep the page for next time. The service worker only sees requests made after it starts,
 * so on the first visit the page has to save its own files.
 */
async function prepareOffline() {
  if (!("serviceWorker" in navigator) || process.env.NODE_ENV !== "production") return;
  await navigator.serviceWorker.register("/sw.js");
  const files = performance.getEntriesByType("resource").map((e) => e.name);
  const mine = files.filter((f) => f.startsWith(`${location.origin}/_next/static/`));
  await (await caches.open("lightlog-v1")).addAll(["/", ...new Set(mine)]);
}

export default function Page() {
  const { observations, now, failed, add, reload } = useLocalLog();
  const [reached, setReached] = useState<boolean | null>(null);

  const send = useCallback(async () => {
    try {
      await sync(homeKey());
      setReached(true);
    } catch {
      setReached(false); // offline or the server is down: the reports stay here and go next time
    }
    await reload();
  }, [reload]);

  useEffect(() => {
    prepareOffline().catch(console.warn);
    void send();
    const timer = setInterval(send, SYNC_EVERY);
    window.addEventListener("online", send);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", send);
    };
  }, [send]);

  const waiting = observations.filter((o) => o.receivedAt === null).length;
  let saved = reached === null ? "" : "All reports are sent.";
  if (waiting) saved = `${waiting} ${waiting === 1 ? "report is" : "reports are"} saved on this phone and waiting to be sent.`;
  else if (reached === false) saved = "Can't reach the server. You can keep reporting.";
  if (failed) saved = "This browser would not save the report. Private windows sometimes block storage.";

  return (
    <div className="page">
      <header><h1>LightLog</h1></header>
      <main>
        {now === null ? (
          <p className="muted">Opening your log…</p>
        ) : (
          <LightLog
            observations={observations}
            now={now}
            saved={saved}
            onReport={async (state) => {
              await add(state);
              void send();
            }}
          >
            <Household onJoined={send} />
          </LightLog>
        )}
      </main>
    </div>
  );
}

function Household({ onJoined }: { onJoined: () => void }) {
  const [key, setKey] = useState("");
  const [message, setMessage] = useState("");
  return (
    <details className="card">
      <summary>Add another phone in this home</summary>
      <p>On the other phone, paste this key. Anyone who has it can read and add to your log, so keep it private.</p>
      <code className="key">{homeKey()}</code>
      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const next = key.trim().toLowerCase();
          if (!isHomeKey(next)) return setMessage("That is not a household key. It has 64 letters and numbers.");
          setHomeKey(next);
          await clearObservations();
          setMessage("This phone has joined the other household.");
          onJoined();
        }}
      >
        <label htmlFor="key">Join a household. Reports already on this phone are removed from it.</label>
        <input id="key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required />
        <button type="submit" className="button">Join</button>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
