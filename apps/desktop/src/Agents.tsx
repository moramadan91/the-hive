import { useEffect, useState } from "react";
import { Stage } from "./Stage";
import { call, errorMessage, type Agent } from "./api";
export function Agents() {
  const [agents, setAgents] = useState<Agent[]>([]),
    [error, setError] = useState(""),
    [looking, setLooking] = useState(true);
  async function load() {
    setLooking(true);
    try {
      setAgents(await call<Agent[]>("agents.list", { rescan: true }));
      setError("");
    } catch (e) {
      setError(errorMessage(e));
    }
    setLooking(false);
  }
  useEffect(() => {
    void load();
  }, []);
  return (
    <Stage scene="Agent Manager">
      <h2>Agent Manager</h2>
      <p>
        This only checks that the program is installed. Connecting accounts
        comes in the next phase.
      </p>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="agent-list">
        {agents.map((a) => (
          <div className="agent-row" key={a.id}>
            <i className={`dot${a.installed ? " good" : ""}`} />
            <b>{a.name}</b>
            <span>{a.installed ? a.version || "Installed" : "Not found"}</span>
            {a.installed && <code title={a.path || ""}>{a.path}</code>}
          </div>
        ))}
      </div>
      <button className="btn" disabled={looking} onClick={() => void load()}>
        {looking ? "Looking…" : "Look again"}
      </button>
    </Stage>
  );
}
