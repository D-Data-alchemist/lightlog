/** The static demo: the same components and engine as the Next.js app, without a server. */
import { StrictMode, useState } from "react";
import { createRoot } from "react-dom/client";
import { LightLog } from "../../components/LightLog.tsx";
import { StreetSimulation } from "../../components/StreetSimulation.tsx";
import { useLocalLog } from "../../components/useLocalLog.ts";
import "../../components/styles.css";

function MyLog() {
  const { observations, now, failed, add } = useLocalLog();
  if (now === null) return <p className="muted">Opening your log…</p>;
  const saved = failed
    ? "This browser would not save the report. Private windows sometimes block storage."
    : "This demo has no server. Your reports stay in this browser.";
  return <LightLog observations={observations} now={now} saved={saved} onReport={add} />;
}

const TABS = [
  { id: "street", label: "Street simulation" },
  { id: "mine", label: "My log" },
] as const;

function Demo() {
  const [tab, setTab] = useState<(typeof TABS)[number]["id"]>("street");
  return (
    <div className="page">
      <header>
        <h1>LightLog</h1>
        <fieldset>
          <legend className="sr-only">Show</legend>
          {TABS.map(({ id, label }) => (
            <label key={id} className="choice">
              <input type="radio" name="tab" checked={tab === id} onChange={() => setTab(id)} />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      </header>
      <main>{tab === "street" ? <StreetSimulation /> : <MyLog />}</main>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<StrictMode><Demo /></StrictMode>);
